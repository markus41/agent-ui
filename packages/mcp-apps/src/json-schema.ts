import { isJsonObject } from './protocol.js';
import { ProtocolError, type JsonObject, type JsonPrimitive, type JsonValue } from './types.js';

export type JsonSchemaValidator = (value: JsonValue) => string | null;

/** JSON shape that also accepts deeply readonly literals, i.e. `as const` schemas. */
export type ReadonlyJsonValue = JsonPrimitive | ReadonlyJsonObject | readonly ReadonlyJsonValue[];
export type ReadonlyJsonObject = { readonly [key: string]: ReadonlyJsonValue };

type Simplify<T> = { [K in keyof T]: T[K] };

type RequiredPropertyKeys<TSchema> =
  TSchema extends { readonly required: readonly (infer TKey extends string)[] } ? TKey : never;

type InferProperties<TProperties, TRequired extends string> = Simplify<
  & { readonly [K in keyof TProperties as K extends TRequired ? K : never]: InferJsonSchema<TProperties[K]> }
  & { readonly [K in keyof TProperties as K extends TRequired ? never : K]?: InferJsonSchema<TProperties[K]> }
>;

type InferObjectSchema<TSchema> = TSchema extends { readonly properties: infer TProperties }
  ? InferProperties<TProperties, RequiredPropertyKeys<TSchema>>
  : JsonObject;

type InferArraySchema<TSchema> = TSchema extends { readonly items: infer TItems }
  ? InferJsonSchema<TItems>[]
  : JsonValue[];

/**
 * Infer the value described by a schema in the enforced subset. Anything the subset
 * does not cover — including a schema literal that was not narrowed with `as const` —
 * falls back to the untyped `JsonValue`/`JsonObject` shape.
 */
export type InferJsonSchema<TSchema> =
  TSchema extends { readonly const: infer TConst extends JsonValue } ? TConst
    : TSchema extends { readonly enum: readonly (infer TEnum extends JsonValue)[] } ? TEnum
      : TSchema extends { readonly type: 'string' } ? string
        : TSchema extends { readonly type: 'number' | 'integer' } ? number
          : TSchema extends { readonly type: 'boolean' } ? boolean
            : TSchema extends { readonly type: 'null' } ? null
              : TSchema extends { readonly type: 'array' } ? InferArraySchema<TSchema>
                : TSchema extends { readonly type: 'object' } ? InferObjectSchema<TSchema>
                  : JsonValue;

/** App-tool arguments stay an object; an unrecognised schema keeps plain `JsonObject`. */
export type InferAppToolArguments<TSchema> = TSchema extends { readonly type: 'object' }
  ? InferObjectSchema<TSchema>
  : JsonObject;

const ANNOTATION_KEYS = new Set(['$schema', '$id', 'title', 'description', 'default', 'examples', 'deprecated', 'readOnly', 'writeOnly']);
const VALIDATION_KEYS = new Set([
  'type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const',
  'minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems',
  'oneOf', 'anyOf', 'format', '$ref',
]);
/** Definition containers: inert unless resolved from the root by `$ref`. */
const STRUCTURAL_KEYS = new Set(['definitions', '$defs']);
const JSON_TYPES = new Set(['null', 'boolean', 'object', 'array', 'number', 'integer', 'string']);
const SUPPORTED_FORMATS = new Set(['uri', 'date-time', 'email']);

/** Recursion guard shared by schema nesting (properties/items/oneOf/anyOf) and `$ref` chasing. */
const MAX_SCHEMA_DEPTH = 32;
/** Bounds oneOf/anyOf so a hostile schema cannot force unbounded branch compilation. */
const MAX_SUBSCHEMAS = 16;
const REF_PATTERN = /^#\/(definitions|\$defs)\/([A-Za-z0-9_-]+)$/;
// Conservative, linear-time (no nested quantifiers) — safe against ReDoS on hostile input.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_TIME_PATTERN =
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/i;

function isAbsoluteUri(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isRfc3339DateTime(value: string): boolean {
  if (!DATE_TIME_PATTERN.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (day > daysInMonth(year, month)) return false;
  return Number.isFinite(Date.parse(value));
}

function equalJson(left: JsonValue, right: JsonValue): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => equalJson(value, right[index] as JsonValue));
  }
  if (isJsonObject(left) && isJsonObject(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    return leftKeys.length === rightKeys.length && leftKeys.every(
      (key) => Object.hasOwn(right, key) && equalJson(left[key] as JsonValue, right[key] as JsonValue),
    );
  }
  return false;
}

function actualType(value: JsonValue): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (isJsonObject(value)) return 'object';
  return typeof value;
}

function compileSubschemas(
  value: JsonValue,
  keyword: 'oneOf' | 'anyOf',
  path: string,
  root: JsonObject,
  depth: number,
): readonly JsonSchemaValidator[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ProtocolError(`${path}.${keyword} must be a non-empty array.`);
  }
  if (value.length > MAX_SUBSCHEMAS) {
    throw new ProtocolError(`${path}.${keyword} must have at most ${MAX_SUBSCHEMAS} subschemas.`);
  }
  return value.map((entry, index) => {
    if (!isJsonObject(entry)) throw new ProtocolError(`${path}.${keyword}[${index}] must be an object schema.`);
    return compile(entry, `${path}.${keyword}[${index}]`, root, depth + 1);
  });
}

function resolveRef(ref: string, path: string, root: JsonObject, depth: number): JsonSchemaValidator {
  const match = REF_PATTERN.exec(ref);
  if (!match) {
    throw new ProtocolError(`${path}.$ref must be '#/definitions/<name>' or '#/$defs/<name>'.`);
  }
  const bucketKey = match[1] as string;
  const name = match[2] as string;
  const bucket = root[bucketKey];
  if (!isJsonObject(bucket) || !Object.hasOwn(bucket, name)) {
    throw new ProtocolError(`${path}.$ref target '${ref}' was not found.`);
  }
  const target = bucket[name];
  if (!isJsonObject(target)) throw new ProtocolError(`${path}.$ref target '${ref}' was not found.`);
  return compile(target, `${path}.$ref(${ref})`, root, depth + 1);
}

function compile(schema: JsonObject, path: string, root: JsonObject, depth: number): JsonSchemaValidator {
  if (depth > MAX_SCHEMA_DEPTH) {
    throw new ProtocolError(`${path} exceeds the maximum JSON Schema nesting depth.`);
  }

  for (const key of Object.keys(schema)) {
    if (!ANNOTATION_KEYS.has(key) && !VALIDATION_KEYS.has(key) && !STRUCTURAL_KEYS.has(key)) {
      throw new ProtocolError(`${path} uses unsupported JSON Schema keyword ${key}.`);
    }
  }

  for (const key of STRUCTURAL_KEYS) {
    const bucket = schema[key];
    if (bucket === undefined) continue;
    if (!isJsonObject(bucket) || Object.values(bucket).some((entry) => !isJsonObject(entry))) {
      throw new ProtocolError(`${path}.${key} must be an object mapping names to object schemas.`);
    }
  }

  const refValue = schema['$ref'];
  if (refValue !== undefined) {
    if (typeof refValue !== 'string') throw new ProtocolError(`${path}.$ref must be a string.`);
    const extraKeys = Object.keys(schema).filter(
      (key) => key !== '$ref' && !ANNOTATION_KEYS.has(key) && !STRUCTURAL_KEYS.has(key),
    );
    if (extraKeys.length > 0) {
      throw new ProtocolError(`${path}.$ref must not be combined with other schema keywords.`);
    }
    return resolveRef(refValue, path, root, depth);
  }

  const typeValue = schema['type'];
  let types: readonly string[] | undefined;
  if (typeof typeValue === 'string') types = [typeValue];
  else if (Array.isArray(typeValue) && typeValue.length > 0 && typeValue.every((entry) => typeof entry === 'string')) {
    types = [...new Set(typeValue as string[])];
  } else if (typeValue !== undefined) {
    throw new ProtocolError(`${path}.type must be a JSON Schema type or non-empty type array.`);
  }
  if (types?.some((type) => !JSON_TYPES.has(type))) {
    throw new ProtocolError(`${path}.type contains an unsupported JSON type.`);
  }

  const requiredValue = schema['required'];
  let required: readonly string[] = [];
  if (requiredValue !== undefined) {
    if (!Array.isArray(requiredValue) || requiredValue.some((entry) => typeof entry !== 'string')) {
      throw new ProtocolError(`${path}.required must be a string array.`);
    }
    required = [...new Set(requiredValue as string[])];
  }

  const propertiesValue = schema['properties'];
  const properties = new Map<string, JsonSchemaValidator>();
  if (propertiesValue !== undefined) {
    if (!isJsonObject(propertiesValue)) throw new ProtocolError(`${path}.properties must be an object.`);
    for (const [name, child] of Object.entries(propertiesValue)) {
      if (!isJsonObject(child)) throw new ProtocolError(`${path}.properties.${name} must be an object schema.`);
      properties.set(name, compile(child, `${path}.properties.${name}`, root, depth + 1));
    }
  }

  const additionalValue = schema['additionalProperties'];
  let additional: boolean | JsonSchemaValidator = true;
  if (typeof additionalValue === 'boolean') additional = additionalValue;
  else if (isJsonObject(additionalValue)) additional = compile(additionalValue, `${path}.additionalProperties`, root, depth + 1);
  else if (additionalValue !== undefined) throw new ProtocolError(`${path}.additionalProperties must be boolean or a schema.`);

  const itemsValue = schema['items'];
  let items: JsonSchemaValidator | undefined;
  if (itemsValue !== undefined) {
    if (!isJsonObject(itemsValue)) throw new ProtocolError(`${path}.items must be an object schema.`);
    items = compile(itemsValue, `${path}.items`, root, depth + 1);
  }

  const enumValue = schema['enum'];
  if (enumValue !== undefined && (!Array.isArray(enumValue) || enumValue.length === 0)) {
    throw new ProtocolError(`${path}.enum must be a non-empty array.`);
  }
  const enumEntries = enumValue as readonly JsonValue[] | undefined;
  const hasConst = Object.hasOwn(schema, 'const');
  const constValue = schema['const'] as JsonValue;

  const numericConstraints = ['minimum', 'maximum'] as const;
  for (const key of numericConstraints) {
    const value = schema[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) {
      throw new ProtocolError(`${path}.${key} must be a finite number.`);
    }
  }
  const lengthConstraints = ['minLength', 'maxLength', 'minItems', 'maxItems'] as const;
  for (const key of lengthConstraints) {
    const value = schema[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)) {
      throw new ProtocolError(`${path}.${key} must be a non-negative integer.`);
    }
  }

  const formatValue = schema['format'];
  if (formatValue !== undefined && (typeof formatValue !== 'string' || !SUPPORTED_FORMATS.has(formatValue))) {
    throw new ProtocolError(`${path}.format must be one of: ${[...SUPPORTED_FORMATS].join(', ')}.`);
  }

  const oneOfValue = schema['oneOf'];
  const oneOfValidators = oneOfValue !== undefined
    ? compileSubschemas(oneOfValue, 'oneOf', path, root, depth)
    : undefined;
  const anyOfValue = schema['anyOf'];
  const anyOfValidators = anyOfValue !== undefined
    ? compileSubschemas(anyOfValue, 'anyOf', path, root, depth)
    : undefined;

  return (value) => {
    if (types) {
      const actual = actualType(value);
      const accepted = types.includes(actual) || (actual === 'number' && Number.isInteger(value) && types.includes('integer'));
      if (!accepted) return `${path} must be ${types.join(' or ')}.`;
    }
    if (enumEntries && !enumEntries.some((entry) => equalJson(entry, value))) return `${path} is not an allowed enum value.`;
    if (hasConst && !equalJson(constValue, value)) return `${path} does not match const.`;
    if (oneOfValidators) {
      const matchCount = oneOfValidators.reduce((count, validator) => count + (validator(value) === null ? 1 : 0), 0);
      if (matchCount !== 1) return `${path}.oneOf must match exactly one subschema.`;
    }
    if (anyOfValidators && !anyOfValidators.some((validator) => validator(value) === null)) {
      return `${path}.anyOf must match at least one subschema.`;
    }

    if (isJsonObject(value)) {
      for (const name of required) if (!Object.hasOwn(value, name)) return `${path}.${name} is required.`;
      for (const [name, child] of Object.entries(value)) {
        const validator = properties.get(name);
        if (validator) {
          const error = validator(child);
          if (error) return error;
        } else if (additional === false) return `${path}.${name} is not allowed.`;
        else if (typeof additional === 'function') {
          const error = additional(child);
          if (error) return error;
        }
      }
    }
    if (Array.isArray(value)) {
      const minItems = schema['minItems'];
      const maxItems = schema['maxItems'];
      if (typeof minItems === 'number' && value.length < minItems) return `${path} has too few items.`;
      if (typeof maxItems === 'number' && value.length > maxItems) return `${path} has too many items.`;
      if (items) for (const child of value) {
        const error = items(child);
        if (error) return error;
      }
    }
    if (typeof value === 'string') {
      const minLength = schema['minLength'];
      const maxLength = schema['maxLength'];
      if (typeof minLength === 'number' && [...value].length < minLength) return `${path} is too short.`;
      if (typeof maxLength === 'number' && [...value].length > maxLength) return `${path} is too long.`;
      if (formatValue === 'uri' && !isAbsoluteUri(value)) return `${path} must be an absolute URI.`;
      if (formatValue === 'date-time' && !isRfc3339DateTime(value)) return `${path} must be an RFC 3339 date-time.`;
      if (formatValue === 'email' && !EMAIL_PATTERN.test(value)) return `${path} must be a valid email address.`;
    }
    if (typeof value === 'number') {
      const minimum = schema['minimum'];
      const maximum = schema['maximum'];
      if (typeof minimum === 'number' && value < minimum) return `${path} is below minimum.`;
      if (typeof maximum === 'number' && value > maximum) return `${path} is above maximum.`;
    }
    return null;
  };
}

/** Compile the deliberately bounded JSON Schema subset enforced for app tools. */
export function compileJsonSchema(schema: JsonObject, label: string): JsonSchemaValidator {
  return compile(schema, label, schema, 0);
}
