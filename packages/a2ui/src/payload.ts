import { z } from 'zod';

/**
 * A representative instance of a props schema — one real value per required
 * prop, so that parsing it proves the schema is satisfiable.
 *
 * Every branch returns a value the corresponding type accepts. An unsupported
 * type THROWS rather than returning undefined: a generator that quietly emits
 * undefined passes `safeParse` on any all-optional schema, and the guard built
 * on it would go green while proving nothing. Loud is the whole point.
 */
function sampleValue(schema: z.ZodTypeAny, path: string): unknown {
  const def = schema._def;

  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    return sampleValue(def.innerType as z.ZodTypeAny, path);
  }
  if (schema instanceof z.ZodDefault) {
    return sampleValue(def.innerType as z.ZodTypeAny, path);
  }
  if (schema instanceof z.ZodEffects) {
    return sampleValue(def.schema as z.ZodTypeAny, path);
  }
  if (schema instanceof z.ZodString) {
    const checks = (def.checks ?? []) as Array<{ kind: string; regex?: RegExp }>;
    if (checks.some((check) => check.kind === 'datetime')) {
      return path.endsWith('.end') ? '2026-01-01T01:00:00Z' : '2026-01-01T00:00:00Z';
    }
    const regexes = checks
      .filter((check) => check.kind === 'regex' && check.regex)
      .map((check) => check.regex!);
    if (regexes.length > 0) {
      return ['sample', 'sample-id', '2026-01-01', '1', ''].find((candidate) =>
        regexes.every((regex) => {
          regex.lastIndex = 0;
          return regex.test(candidate);
        }),
      ) ?? 'sample';
    }
    if ((schema.description ?? '').includes('IANA time zone')) return 'UTC';
    return 'sample';
  }
  if (schema instanceof z.ZodNumber) {
    const checks = (def.checks ?? []) as Array<{ kind: string; value?: number; inclusive?: boolean }>;
    const minimum = checks
      .filter((check) => check.kind === 'min' && typeof check.value === 'number')
      .reduce(
        (value, check) => Math.max(value, check.value! + (check.inclusive === false ? 1 : 0)),
        1,
      );
    return checks
      .filter((check) => check.kind === 'max' && typeof check.value === 'number')
      .reduce(
        (value, check) => Math.min(value, check.value! - (check.inclusive === false ? 1 : 0)),
        minimum,
      );
  }
  if (schema instanceof z.ZodBoolean) return true;
  if (schema instanceof z.ZodLiteral) return def.value;
  if (schema instanceof z.ZodEnum) return (def.values as string[])[0];
  if (schema instanceof z.ZodNativeEnum) return Object.values(def.values as object)[0];
  if (schema instanceof z.ZodUnknown || schema instanceof z.ZodAny) return 'sample';
  if (schema instanceof z.ZodArray) {
    // One element, never zero: an empty array parses against any element type,
    // so element validation would never be exercised.
    return [sampleValue(def.type as z.ZodTypeAny, `${path}[0]`)];
  }
  if (schema instanceof z.ZodRecord) {
    return { key: sampleValue(def.valueType as z.ZodTypeAny, `${path}.key`) };
  }
  if (schema instanceof z.ZodUnion) {
    return sampleValue((def.options as z.ZodTypeAny[])[0]!, path);
  }
  if (schema instanceof z.ZodDiscriminatedUnion) {
    return sampleValue((def.options as z.ZodTypeAny[])[0]!, path);
  }
  if (schema instanceof z.ZodObject) {
    return samplePayload(schema as z.ZodObject<z.ZodRawShape>, path);
  }

  throw new Error(
    `cannot generate a sample for "${path}" (${schema.constructor.name}). ` +
      'Add a branch to sampleValue rather than letting it emit undefined.',
  );
}

export function samplePayload(
  schema: z.ZodObject<z.ZodRawShape>,
  path = '',
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, prop] of Object.entries(schema.shape)) {
    out[key] = sampleValue(prop as z.ZodTypeAny, path ? `${path}.${key}` : key);
  }
  return out;
}
