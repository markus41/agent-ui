import type { A2UIFunctionReturnType, A2UIRuntimeErrorCode } from './runtime.js';

export type JsonLimits = { readonly jsonDepth: number; readonly jsonValues: number };

const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor']);
const bindingKeys = new Set(['path']);
export const missing = Symbol('missing');

export function isNodeId(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256) return false;
  for (let index = 0; index < value.length; index += 1) {
    if (isAsciiControl(value.charCodeAt(index))) return false;
  }
  return true;
}

export function isAsciiControl(code: number): boolean {
  return code < 32 || code === 127;
}

export class RuntimeFault extends Error {
  readonly code: A2UIRuntimeErrorCode;
  readonly path: string;
  readonly surfaceId: string | undefined;
  readonly componentId: string | undefined;

  constructor(
    code: A2UIRuntimeErrorCode,
    path: string,
    message: string,
    surfaceId?: string,
    componentId?: string,
  ) {
    super(message);
    this.code = code;
    this.path = path;
    this.surfaceId = surfaceId;
    this.componentId = componentId;
  }
}

export function escapePointer(value: string): string {
  return value.replaceAll('~', '~0').replaceAll('/', '~1');
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function freeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freeze(child);
  return Object.freeze(value);
}

export function cloneJson(
  value: unknown,
  path: string,
  limits: JsonLimits,
  counter = { values: 0 },
  depth = 0,
  ancestors = new Set<object>(),
): unknown {
  counter.values += 1;
  if (counter.values > limits.jsonValues) {
    throw new RuntimeFault('INVALID_JSON', path, `JSON value limit of ${limits.jsonValues} exceeded`);
  }
  if (depth > limits.jsonDepth) {
    throw new RuntimeFault('INVALID_JSON', path, `JSON depth limit of ${limits.jsonDepth} exceeded`);
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RuntimeFault('INVALID_JSON', path, 'number must be finite');
    return value;
  }
  if (typeof value !== 'object') {
    throw new RuntimeFault('INVALID_JSON', path, `unsupported JSON value ${typeof value}`);
  }
  if (ancestors.has(value)) throw new RuntimeFault('INVALID_JSON', path, 'cyclic JSON is not allowed');
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return freeze(
        value.map((entry, index) =>
          cloneJson(entry, `${path}/${index}`, limits, counter, depth + 1, ancestors),
        ),
      );
    }
    if (!isRecord(value)) {
      throw new RuntimeFault('INVALID_JSON', path, 'only plain JSON objects are allowed');
    }
    const result: Record<string, unknown> = {};
    const descriptors = Object.entries(Object.getOwnPropertyDescriptors(value));
    descriptors.sort(([left], [right]) => left < right ? -1 : Number(left > right));
    for (const [key, descriptor] of descriptors) {
      if (forbiddenKeys.has(key)) {
        throw new RuntimeFault('INVALID_JSON', `${path}/${escapePointer(key)}`, 'unsafe object key');
      }
      if (!Object.hasOwn(descriptor, 'value')) {
        throw new RuntimeFault(
          'INVALID_JSON',
          `${path}/${escapePointer(key)}`,
          'accessor properties are not JSON',
        );
      }
      Object.defineProperty(result, key, {
        value: cloneJson(
          descriptor.value,
          `${path}/${escapePointer(key)}`,
          limits,
          counter,
          depth + 1,
          ancestors,
        ),
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
    return freeze(result);
  } finally {
    ancestors.delete(value);
  }
}

export function cloneRecord(value: unknown, path: string, limits: JsonLimits): Readonly<Record<string, unknown>> {
  if (!isRecord(value)) throw new RuntimeFault('INVALID_JSON', path, 'expected a plain JSON object');
  return cloneJson(value, path, limits) as Readonly<Record<string, unknown>>;
}

export function parsePointer(path: string): readonly string[] {
  if (path === '' || path === '/') return [];
  if (!path.startsWith('/')) throw new RuntimeFault('INVALID_PATH', path, 'JSON Pointer must start with /');
  return path.slice(1).split('/').map((segment) => {
    if (/~(?:[^01]|$)/u.test(segment)) {
      throw new RuntimeFault('INVALID_PATH', path, 'JSON Pointer contains an invalid escape');
    }
    const decoded = segment.replaceAll('~1', '/').replaceAll('~0', '~');
    if (forbiddenKeys.has(decoded)) throw new RuntimeFault('INVALID_PATH', path, 'unsafe path segment');
    return decoded;
  });
}

export function readPointer(root: unknown, path: string): unknown {
  let current = root;
  for (const segment of parsePointer(path)) {
    if (Array.isArray(current)) {
      if (!/^(?:0|[1-9]\d*)$/u.test(segment)) return missing;
      const index = Number(segment);
      if (index >= current.length) return missing;
      current = Array.prototype.at.call(current, index);
      continue;
    }
    if (!isRecord(current) || !Object.hasOwn(current, segment)) return missing;
    current = Reflect.get(current, segment);
  }
  return current;
}

export function scopedPath(path: string, basePath: string): string {
  if (path.startsWith('/')) return path;
  if (path === '') return basePath;
  if (path.startsWith('../') || path === '..' || path.startsWith('./')) {
    throw new RuntimeFault('INVALID_PATH', path, 'relative paths may not traverse scope');
  }
  const base = basePath === '/' ? '' : basePath.replace(/\/$/u, '');
  return `${base}/${path}`;
}

export function isBinding(value: unknown): value is { readonly path: string } {
  return (
    isRecord(value) &&
    Object.keys(value).length === 1 &&
    Object.keys(value).every((key) => bindingKeys.has(key)) &&
    typeof value.path === 'string'
  );
}

export function isFunctionCall(value: unknown): value is {
  readonly call: string;
  readonly args?: Readonly<Record<string, unknown>>;
  readonly catalogId?: string;
  readonly returnType?: A2UIFunctionReturnType;
} {
  return (
    isRecord(value) &&
    typeof value.call === 'string' &&
    (value.call === '@index' || /^(?:_|\p{ID_Start})(?:_|\p{ID_Continue})*$/u.test(value.call)) &&
    Object.keys(value).every((key) => ['call', 'args', 'catalogId', 'returnType'].includes(key)) &&
    (value.args === undefined || isRecord(value.args)) &&
    (value.catalogId === undefined || typeof value.catalogId === 'string') &&
    (value.returnType === undefined ||
      ['string', 'number', 'boolean', 'array', 'object', 'any', 'void'].includes(
        String(value.returnType),
      ))
  );
}
