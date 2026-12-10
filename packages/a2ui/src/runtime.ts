import { CATALOG_ID } from '@ahling_dev/agent-ui-core';
import type { A2UIComponentDefinition, A2UIRenderContext } from './catalog.js';
import { validateA2UICatalog } from './wire.js';
import {
  createA2UIActionEnvelope,
  createA2UIActionTransportMetadata,
  createA2UIFunctionResponseEnvelope,
  DEFAULT_A2UI_PROTOCOL_VERSION,
  parseA2UIMessage,
  type A2UIActionEnvelope,
  type A2UIActionTransportMetadata,
  type A2UIFunctionResponseEnvelope,
  type A2UIProtocolVersion,
  type A2UIRuntimeNodeInput,
  type A2UIRuntimeOperation,
  A2UI_NAMED_CHILD_SLOTS,
} from './protocol.js';

export type A2UIRuntimeErrorCode =
  | 'INVALID_CATALOG'
  | 'INVALID_MESSAGE'
  | 'INVALID_JSON'
  | 'INVALID_PATH'
  | 'INVALID_COMPONENT'
  | 'DUPLICATE_COMPONENT'
  | 'SURFACE_EXISTS'
  | 'SURFACE_NOT_FOUND'
  | 'CATALOG_NOT_ALLOWED'
  | 'COMPONENT_LIMIT'
  | 'SURFACE_LIMIT'
  | 'RETAINED_VALUE_LIMIT'
  | 'RETAINED_STRING_LIMIT'
  | 'MISSING_ROOT'
  | 'MISSING_CHILD'
  | 'CYCLIC_CHILDREN'
  | 'MAX_DEPTH'
  | 'ACTION_NOT_DECLARED'
  | 'ACTION_NOT_ALLOWED'
  | 'ACTION_REJECTED';

export type A2UIRuntimeError = {
  readonly code: A2UIRuntimeErrorCode;
  readonly message: string;
  readonly path: string;
  readonly surfaceId?: string;
  readonly componentId?: string;
};

export type A2UIRuntimeNodeSnapshot = {
  readonly id: string;
  readonly type: string;
  readonly catalog?: string;
  /**
   * Present only on a node substituted by `onUnknownComponent: 'text-fallback'`:
   * the unregistered component name the payload asked for. The node itself is a
   * registered catalog component; this field is the audit trail, never a type.
   */
  readonly fallbackFor?: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly accessibility?: Readonly<Record<string, unknown>>;
  readonly child?: string;
  readonly children?:
    | readonly string[]
    | { readonly componentId: string; readonly path: string };
  readonly slots: Readonly<Record<string, string | readonly string[] | { readonly componentId: string; readonly path: string }>>;
  readonly action?: A2UIRuntimeAction;
};

export type A2UISurfaceSnapshot = {
  readonly id: string;
  readonly version: A2UIProtocolVersion;
  readonly catalog: string;
  readonly sendData: boolean;
  readonly theme?: unknown;
  readonly data: Readonly<Record<string, unknown>>;
  readonly nodes: readonly A2UIRuntimeNodeSnapshot[];
  readonly errors: readonly A2UIRuntimeError[];
};

export type A2UIRuntimeSnapshot = {
  readonly revision: number;
  readonly surfaces: readonly A2UISurfaceSnapshot[];
};

export type A2UIResolvedNode = {
  readonly id: string;
  readonly type: string;
  readonly basePath: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly accessibility?: Readonly<Record<string, unknown>>;
  readonly children: readonly A2UIResolvedNode[];
};

export type A2UIApplyResult =
  | { readonly ok: true; readonly snapshot: A2UIRuntimeSnapshot }
  | {
      readonly ok: false;
      readonly snapshot: A2UIRuntimeSnapshot;
      readonly errors: readonly A2UIRuntimeError[];
    };

export type A2UIActionHandler = (
  action: A2UIActionEnvelope,
) => unknown | Promise<unknown>;

export type A2UIActionPolicy = (
  action: A2UIActionEnvelope,
) => boolean | { readonly allowed: boolean; readonly reason?: string };

export type A2UIActionRouteResult =
  | {
      readonly ok: true;
      readonly kind: 'event';
      readonly envelope: A2UIActionEnvelope;
      readonly transportMetadata?: A2UIActionTransportMetadata;
      readonly output: unknown;
    }
  | {
      readonly ok: true;
      readonly kind: 'function';
      readonly function: string;
      readonly output: unknown;
    }
  | { readonly ok: false; readonly error: A2UIRuntimeError };

export type A2UIFunctionInvocation = {
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly catalog: string;
  readonly origin: 'binding' | 'action' | 'agent';
  readonly surfaceId?: string;
  readonly componentId?: string;
  readonly returnType?: A2UIFunctionReturnType;
};

export type A2UIFunctionHandler = (invocation: A2UIFunctionInvocation) => unknown;
export type A2UIFunctionPolicy = (
  invocation: A2UIFunctionInvocation,
) => boolean | { readonly allowed: boolean; readonly reason?: string };

export type A2UIComponentCatalog = Readonly<Record<string, A2UIComponentDefinition>>;

/**
 * Explicit catalog-version registry. Every ID owns its definition map; IDs are
 * never aliases for another version's component semantics.
 */
export type A2UICatalogRegistry = Readonly<Record<string, A2UIComponentCatalog>>;

type A2UIRuntimeBaseOptions = {
  readonly catalogId?: string;
  /** Additional catalog IDs accepted only for explicitly allowlisted host functions. */
  readonly acceptedCatalogIds?: readonly string[];
  readonly acceptedVersions?: readonly A2UIProtocolVersion[];
  /** Named handlers are the only executable host capabilities reachable from a payload. */
  readonly actions?: Readonly<Record<string, A2UIActionHandler>>;
  readonly actionPolicy?: A2UIActionPolicy;
  readonly functions?: Readonly<Record<string, A2UIFunctionHandler>>;
  readonly functionPolicy?: A2UIFunctionPolicy;
  /**
   * Resolves person-owned preferences outside the model-authored payload.
   * The component schema validates the result and supplies safe defaults.
   */
  readonly personalizationResolver?: A2UIPersonalizationResolver;
  /**
   * Who announces component state changes. Use `host` only when the composed
   * host supplies one equivalent conditional live region for the surface.
   */
  readonly liveRegionOwnership?: A2UILiveRegionOwnership;
  readonly now?: () => Date;
  readonly nextActionId?: () => string;
  readonly maxSurfaces?: number;
  readonly maxComponentsPerSurface?: number;
  readonly maxTotalComponents?: number;
  readonly maxTreeDepth?: number;
  readonly maxJsonDepth?: number;
  readonly maxJsonValues?: number;
  readonly maxRetainedJsonValues?: number;
  /** Aggregate UTF-8 bytes retained by all untrusted surface strings and JSON keys. */
  readonly maxRetainedStringBytes?: number;
  /** Lifetime-unique surface IDs are retained until this fail-closed bound is reached. */
  readonly maxSeenSurfaceIds?: number;
  /** Lifetime-unique action IDs are retained until this fail-closed bound is reached. */
  readonly maxSeenActionIds?: number;
  readonly maxPendingActions?: number;
  readonly pendingActionTtlMs?: number;
  /**
   * What to do with a component name the surface's catalog does not register.
   *
   * `'error'` (the default) fails the whole message closed. `'text-fallback'`
   * substitutes the catalog's own `HonestState` entry carrying a bounded text
   * equivalent of the unknown node, drops that node's children, actions and
   * accessibility, and still records the `INVALID_COMPONENT` diagnostic on the
   * surface snapshot. It never renders an undeclared component: if the catalog
   * has no usable `HonestState`, the message fails closed as before.
   */
  readonly onUnknownComponent?: A2UIUnknownComponentMode;
};

export type A2UILiveRegionOwnership = 'component' | 'host';

export type A2UIUnknownComponentMode = 'error' | 'text-fallback';

export type A2UIRuntimeOptions = A2UIRuntimeBaseOptions &
  (
    | {
        /** Backward-compatible single-catalog construction. */
        readonly catalog: A2UIComponentCatalog;
        readonly catalogs?: never;
      }
    | {
        /** Versioned catalogs resolved by each surface's declared catalog ID. */
        readonly catalog?: never;
        readonly catalogs: A2UICatalogRegistry;
      }
  );

export type A2UIPersonalizationRequest = {
  readonly surfaceId: string;
  readonly componentId: string;
  readonly componentType: string;
  readonly catalogId: string;
  readonly basePath: string;
};

export type A2UIPersonalizationResolver = (
  request: A2UIPersonalizationRequest,
) => Readonly<Record<string, unknown>> | undefined;

export type A2UIFunctionReturnType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'any'
  | 'void';

export type A2UIRuntimeFunctionCall = {
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly catalog?: string;
  readonly returnType?: A2UIFunctionReturnType;
};
export type A2UIRuntimeAction =
  | {
      readonly kind: 'event';
      readonly name: string;
      readonly context: Readonly<Record<string, unknown>>;
      readonly wantResponse: boolean;
      readonly userMessage?: unknown;
      readonly responsePath?: string;
    }
  | { readonly kind: 'function'; readonly call: A2UIRuntimeFunctionCall };
type StoredFunctionCall = A2UIRuntimeFunctionCall;
type StoredAction = A2UIRuntimeAction;
type StoredChildren = readonly string[] | { readonly componentId: string; readonly path: string };
type StoredSlot = string | StoredChildren;
type StoredNode = {
  readonly id: string;
  readonly type: string;
  readonly catalog?: string;
  readonly fallbackFor?: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly accessibility?: Readonly<Record<string, unknown>>;
  readonly child?: string;
  readonly children?: StoredChildren;
  readonly slots: Readonly<Record<string, StoredSlot>>;
  readonly action?: StoredAction;
};
type StoredSurface = {
  readonly id: string;
  readonly version: A2UIProtocolVersion;
  readonly catalog: string;
  readonly sendData: boolean;
  readonly theme?: unknown;
  readonly nodes: Map<string, StoredNode>;
  readonly data: Readonly<Record<string, unknown>>;
};

function isChildTemplate(
  value: StoredChildren,
): value is { readonly componentId: string; readonly path: string } {
  return !Array.isArray(value);
}

type Limits = {
  readonly surfaces: number;
  readonly components: number;
  readonly totalComponents: number;
  readonly treeDepth: number;
  readonly jsonDepth: number;
  readonly jsonValues: number;
  readonly retainedJsonValues: number;
  readonly retainedStringBytes: number;
  readonly seenSurfaceIds: number;
  readonly seenActionIds: number;
  readonly pendingActions: number;
  readonly pendingActionTtlMs: number;
};

const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor']);
const bindingKeys = new Set(['path']);
const missing = Symbol('missing');

function isNodeId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 256 &&
    !/[\u0000-\u001f\u007f]/u.test(value)
  );
}

class RuntimeFault extends Error {
  constructor(
    readonly code: A2UIRuntimeErrorCode,
    readonly path: string,
    message: string,
    readonly surfaceId?: string,
    readonly componentId?: string,
  ) {
    super(message);
  }
}

function issue(error: RuntimeFault): A2UIRuntimeError {
  return freeze({
    code: error.code,
    message: error.message,
    path: error.path,
    ...(error.surfaceId === undefined ? {} : { surfaceId: error.surfaceId }),
    ...(error.componentId === undefined ? {} : { componentId: error.componentId }),
  });
}

function escapePointer(value: string): string {
  return value.replaceAll('~', '~0').replaceAll('/', '~1');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function freeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freeze(child);
  return Object.freeze(value);
}

function cloneJson(
  value: unknown,
  path: string,
  limits: Limits,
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
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of Object.keys(descriptors).sort()) {
      if (forbiddenKeys.has(key)) {
        throw new RuntimeFault('INVALID_JSON', `${path}/${escapePointer(key)}`, 'unsafe object key');
      }
      const descriptor = descriptors[key]!;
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

function cloneRecord(value: unknown, path: string, limits: Limits): Readonly<Record<string, unknown>> {
  if (!isRecord(value)) throw new RuntimeFault('INVALID_JSON', path, 'expected a plain JSON object');
  return cloneJson(value, path, limits) as Readonly<Record<string, unknown>>;
}

function parsePointer(path: string): readonly string[] {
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

function readPointer(root: unknown, path: string): unknown | typeof missing {
  let current = root;
  for (const segment of parsePointer(path)) {
    if (Array.isArray(current)) {
      if (!/^(?:0|[1-9]\d*)$/u.test(segment)) return missing;
      const index = Number(segment);
      if (index >= current.length) return missing;
      current = current[index];
      continue;
    }
    if (!isRecord(current) || !Object.hasOwn(current, segment)) return missing;
    current = current[segment];
  }
  return current;
}

/** Reads a root binding in a host-owned function invocation. */
export function readA2UIDataPointer(root: unknown, path: string): unknown {
  const value = readPointer(root, scopedPath(path, '/'));
  return value === missing ? undefined : value;
}

function scopedPath(path: string, basePath: string): string {
  if (path.startsWith('/')) return path;
  if (path === '') return basePath;
  if (path.startsWith('../') || path === '..' || path.startsWith('./')) {
    throw new RuntimeFault('INVALID_PATH', path, 'relative paths may not traverse scope');
  }
  const base = basePath === '/' ? '' : basePath.replace(/\/$/u, '');
  return `${base}/${path}`;
}

function setPointer(
  root: Readonly<Record<string, unknown>>,
  path: string,
  value: unknown,
  deleting: boolean,
): Readonly<Record<string, unknown>> {
  const segments = parsePointer(path);
  if (segments.length === 0) {
    if (deleting) return freeze({});
    if (!isRecord(value)) {
      throw new RuntimeFault('INVALID_PATH', path, 'the root data model must remain an object');
    }
    return value;
  }

  const write = (current: unknown, index: number): unknown => {
    const segment = segments[index]!;
    const terminal = index === segments.length - 1;
    if (Array.isArray(current)) {
      if (!/^(?:0|[1-9]\d*)$/u.test(segment)) {
        throw new RuntimeFault('INVALID_PATH', path, 'array path segment must be an index');
      }
      const position = Number(segment);
      if (position > current.length) {
        throw new RuntimeFault('INVALID_PATH', path, 'array index may not create sparse values');
      }
      const next = [...current];
      if (terminal) {
        if (deleting) {
          if (position < next.length) next.splice(position, 1);
        } else if (position === next.length) next.push(value);
        else next[position] = value;
      } else {
        const child = position < next.length ? next[position] : {};
        const updated = write(child ?? {}, index + 1);
        if (position === next.length) next.push(updated);
        else next[position] = updated;
      }
      return freeze(next);
    }

    if (current !== undefined && current !== null && !isRecord(current)) {
      throw new RuntimeFault('INVALID_PATH', path, 'path traverses a scalar value');
    }
    const next: Record<string, unknown> = { ...(current as Record<string, unknown> | null) };
    if (terminal) {
      if (deleting) delete next[segment];
      else next[segment] = value;
    } else {
      next[segment] = write(next[segment] ?? {}, index + 1);
    }
    return freeze(next);
  };

  return write(root, 0) as Readonly<Record<string, unknown>>;
}

function isBinding(value: unknown): value is { readonly path: string } {
  return (
    isRecord(value) &&
    Object.keys(value).length === 1 &&
    Object.keys(value).every((key) => bindingKeys.has(key)) &&
    typeof value.path === 'string'
  );
}

function isFunctionCall(value: unknown): value is {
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

function containsFunctionCall(value: unknown): boolean {
  if (isFunctionCall(value)) return true;
  if (Array.isArray(value)) return value.some(containsFunctionCall);
  return isRecord(value) && Object.values(value).some(containsFunctionCall);
}

function assertDynamicVersion(
  value: unknown,
  version: A2UIProtocolVersion,
  path: string,
): void {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertDynamicVersion(entry, version, `${path}/${index}`));
    return;
  }
  if (!isRecord(value)) return;
  if (typeof value.call === 'string') {
    if (version !== 'v0.9' && version !== 'v0.9.1' && Object.hasOwn(value, 'returnType')) {
      throw new RuntimeFault(
        'INVALID_COMPONENT',
        `${path}/returnType`,
        'returnType is only valid in v0.9 FunctionCall values',
      );
    }
    if ((version === 'v0.9' || version === 'v0.9.1') && Object.hasOwn(value, 'catalogId')) {
      throw new RuntimeFault(
        'INVALID_COMPONENT',
        `${path}/catalogId`,
        'function catalogId requires protocol v1.0',
      );
    }
  }
  for (const [key, entry] of Object.entries(value)) {
    assertDynamicVersion(entry, version, `${path}/${escapePointer(key)}`);
  }
}

type InvokeFunction = (call: StoredFunctionCall) => unknown | typeof missing;

function resolveValue(
  value: unknown,
  data: unknown,
  basePath: string,
  invoke: InvokeFunction,
): unknown | typeof missing {
  if (isBinding(value)) return readPointer(data, scopedPath(value.path, basePath));
  if (isFunctionCall(value)) {
    const args = resolveValue(value.args ?? {}, data, basePath, invoke);
    if (args === missing || !isRecord(args)) return missing;
    return invoke({
      name: value.call,
      args,
      ...(value.catalogId === undefined ? {} : { catalog: value.catalogId }),
      ...(value.returnType === undefined ? {} : { returnType: value.returnType }),
    });
  }
  if (Array.isArray(value)) {
    const result: unknown[] = [];
    for (const entry of value) {
      const resolved = resolveValue(entry, data, basePath, invoke);
      if (resolved === missing) return missing;
      result.push(resolved);
    }
    return freeze(result);
  }
  if (isRecord(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      const resolved = resolveValue(entry, data, basePath, invoke);
      if (resolved === missing) return missing;
      result[key] = resolved;
    }
    return freeze(result);
  }
  return value;
}

type ValidationResolution = {
  readonly value: unknown;
  readonly dynamicPaths: readonly (readonly (string | number)[])[];
};

function resolveForValidation(
  value: unknown,
  data: unknown,
  basePath: string,
  path: readonly (string | number)[] = [],
): ValidationResolution {
  if (isBinding(value)) {
    const resolved = readPointer(data, scopedPath(value.path, basePath));
    return { value: resolved === missing ? undefined : resolved, dynamicPaths: [path] };
  }
  if (isFunctionCall(value)) return { value: undefined, dynamicPaths: [path] };
  if (Array.isArray(value)) {
    const output: unknown[] = [];
    const dynamicPaths: (readonly (string | number)[])[] = [];
    value.forEach((entry, index) => {
      const resolved = resolveForValidation(entry, data, basePath, [...path, index]);
      output.push(resolved.value);
      dynamicPaths.push(...resolved.dynamicPaths);
    });
    return { value: output, dynamicPaths };
  }
  if (isRecord(value)) {
    const output: Record<string, unknown> = {};
    const dynamicPaths: (readonly (string | number)[])[] = [];
    for (const [key, entry] of Object.entries(value)) {
      const resolved = resolveForValidation(entry, data, basePath, [...path, key]);
      output[key] = resolved.value;
      dynamicPaths.push(...resolved.dynamicPaths);
    }
    return { value: output, dynamicPaths };
  }
  return { value, dynamicPaths: [] };
}

function issueTouchesDynamic(
  issuePath: readonly (string | number)[],
  dynamicPaths: readonly (readonly (string | number)[])[],
): boolean {
  return dynamicPaths.some((dynamicPath) => {
    const common = Math.min(issuePath.length, dynamicPath.length);
    for (let index = 0; index < common; index += 1) {
      if (issuePath[index] !== dynamicPath[index]) return false;
    }
    return true;
  });
}

function parseAction(
  value: unknown,
  path: string,
  limits: Limits,
  version: A2UIProtocolVersion,
): StoredAction | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    throw new RuntimeFault('INVALID_COMPONENT', path, 'action must be a declarative object');
  }
  const keys = Object.keys(value);
  if (keys.length !== 1 || !['event', 'functionCall'].includes(keys[0]!)) {
    throw new RuntimeFault('INVALID_COMPONENT', path, 'action contains unsupported executable fields');
  }
  return Object.hasOwn(value, 'functionCall')
    ? parseFunctionAction(value.functionCall, path, limits, version)
    : parseEventAction(value.event, path, limits, version);
}

function parseFunctionAction(value: unknown, path: string, limits: Limits, version: A2UIProtocolVersion): StoredAction {
  assertDynamicVersion(value, version, `${path}/functionCall`);
  if (!isFunctionCall(value)) {
    throw new RuntimeFault('INVALID_COMPONENT', `${path}/functionCall`, 'invalid function call');
  }
  return freeze({
    kind: 'function',
    call: {
      name: value.call,
      args: cloneRecord(value.args ?? {}, `${path}/functionCall/args`, limits),
      ...(value.catalogId === undefined
        ? {}
        : { catalog: value.catalogId }),
      ...(value.returnType === undefined
        ? {}
        : { returnType: value.returnType }),
    },
  });
}

function parseEventAction(event: unknown, path: string, limits: Limits, version: A2UIProtocolVersion): StoredAction {
  if (!isRecord(event)) throw new RuntimeFault('INVALID_COMPONENT', path, 'invalid event action');
  const eventKeys = Object.keys(event);
  const allowed = version === '1.0'
    ? ['name', 'context', 'userMessage']
    : ['name', 'context', 'wantResponse', 'responsePath'];
  if (eventKeys.some((key) => !allowed.includes(key))) {
    throw new RuntimeFault('INVALID_COMPONENT', path, 'event contains unsupported fields');
  }
  if (!isNodeId(event.name)) {
    throw new RuntimeFault('INVALID_COMPONENT', `${path}/event/name`, 'invalid action name');
  }
  if (
    version !== 'v1.0' &&
    (Object.hasOwn(event, 'wantResponse') || Object.hasOwn(event, 'responsePath'))
  ) {
    throw new RuntimeFault(
      'INVALID_COMPONENT',
      path,
      'wantResponse and responsePath require protocol v1.0',
    );
  }
  assertDynamicVersion(event.context, version, `${path}/event/context`);
  const userMessage = parseUserMessage(event.userMessage, path, limits, version);
  if (event.wantResponse !== undefined && typeof event.wantResponse !== 'boolean') {
    throw new RuntimeFault('INVALID_COMPONENT', `${path}/event/wantResponse`, 'must be boolean');
  }
  if (event.responsePath !== undefined) {
    if (typeof event.responsePath !== 'string') {
      throw new RuntimeFault('INVALID_COMPONENT', `${path}/event/responsePath`, 'must be a JSON Pointer');
    }
    parsePointer(event.responsePath);
  }
  return freeze({
    kind: 'event',
    name: event.name,
    context: cloneRecord(event.context ?? {}, `${path}/event/context`, limits),
    ...(userMessage === undefined ? {} : { userMessage }),
    wantResponse: event.wantResponse ?? false,
    ...(event.responsePath === undefined ? {} : { responsePath: event.responsePath }),
  });
}

function parseUserMessage(value: unknown, path: string, limits: Limits, version: A2UIProtocolVersion) {
  if (value === undefined) return undefined;
  const field = `${path}/event/userMessage`;
  assertDynamicVersion(value, version, field);
  if (typeof value !== 'string' && !isBinding(value) && !isFunctionCall(value)) {
    throw new RuntimeFault('INVALID_COMPONENT', field, 'must resolve to a string');
  }
  return cloneJson(value, field, limits);
}

function parseChildren(value: unknown, path: string): StoredChildren | undefined {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) {
    if (!value.every(isNodeId)) {
      throw new RuntimeFault('INVALID_COMPONENT', path, 'children must contain component IDs');
    }
    return freeze([...value]);
  }
  if (
    isRecord(value) &&
    Object.keys(value).every((key) => key === 'componentId' || key === 'path') &&
    isNodeId(value.componentId) &&
    typeof value.path === 'string'
  ) {
    parsePointer(value.path);
    return freeze({ componentId: value.componentId, path: value.path });
  }
  throw new RuntimeFault('INVALID_COMPONENT', path, 'children must be IDs or an array template');
}

function parseSlot(value: unknown, path: string): StoredSlot {
  if (isNodeId(value)) return value;
  return parseChildren(value, path)!;
}

function parseAccessibility(
  value: unknown,
  path: string,
  limits: Limits,
): Readonly<Record<string, unknown>> | undefined {
  if (value === undefined) return undefined;
  const cloned = cloneRecord(value, path, limits);
  const allowed = new Set(['label', 'description', 'live', 'hidden']);
  const extra = Object.keys(cloned).find((key) => !allowed.has(key));
  if (extra !== undefined) {
    throw new RuntimeFault('INVALID_COMPONENT', `${path}/${escapePointer(extra)}`, 'unknown accessibility field');
  }
  for (const field of ['label', 'description'] as const) {
    const entry = cloned[field];
    if (entry !== undefined && typeof entry !== 'string' && !isBinding(entry) && !isFunctionCall(entry)) {
      throw new RuntimeFault('INVALID_COMPONENT', `${path}/${field}`, 'must resolve to a string');
    }
  }
  const hidden = cloned.hidden;
  if (hidden !== undefined && typeof hidden !== 'boolean' && !isBinding(hidden) && !isFunctionCall(hidden)) {
    throw new RuntimeFault('INVALID_COMPONENT', `${path}/hidden`, 'must resolve to a boolean');
  }
  if (cloned.live !== undefined && !['off', 'polite', 'assertive'].includes(String(cloned.live))) {
    throw new RuntimeFault('INVALID_COMPONENT', `${path}/live`, 'invalid live setting');
  }
  return cloned;
}

function countJsonValues(value: unknown): number {
  if (Array.isArray(value)) return 1 + value.reduce((total, entry) => total + countJsonValues(entry), 0);
  if (isRecord(value)) {
    let total = 1;
    for (const entry of Object.values(value)) total += countJsonValues(entry);
    return total;
  }
  return 1;
}

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0)!;
    bytes += codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
  }
  return bytes;
}

function countJsonStringBytes(value: unknown): number {
  if (typeof value === 'string') return utf8ByteLength(value);
  if (Array.isArray(value)) {
    return value.reduce((total, entry) => total + countJsonStringBytes(entry), 0);
  }
  if (!isRecord(value)) return 0;
  let total = 0;
  for (const [key, entry] of Object.entries(value)) {
    total += utf8ByteLength(key) + countJsonStringBytes(entry);
  }
  return total;
}

/** The one catalog entry a degraded node may become: a designed, honest state. */
const FALLBACK_COMPONENT = 'HonestState';

/**
 * Bounds on the text a degraded node may carry. They are deliberately below
 * `HonestState`'s own schema maxima (200 for `label`, 2000 for the copy
 * fields), so truncation, not a validation failure, is what a long hostile
 * string meets. The substituted props are still parsed by the catalog entry's
 * own schema before anything is stored.
 */
const FALLBACK_TEXT_LIMITS = {
  label: 128,
  componentType: 64,
  propName: 48,
  propValue: 96,
  props: 8,
  copy: 1_000,
} as const;

/**
 * One line of plain text, bounded.
 *
 * Control characters — newlines and NUL included — collapse to spaces so the
 * text stays a single readable line, and the result is never longer than
 * `maxLength`. The output is only ever bound as text by the component, so
 * markup in a hostile prop stays inert characters.
 */
function boundedText(value: string, maxLength: number): string {
  const flattened = value.replaceAll(/[\u0000-\u001f\u007f]/gu, ' ').trim();
  if (flattened.length <= maxLength) return flattened;
  return `${flattened.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

/**
 * The text equivalent of an unrenderable node: its component name and the
 * string-valued props it carried.
 *
 * Only literal strings are described. A binding is `{ path }` and a function
 * call is `{ call }` — neither is a string, so neither is read, resolved, or
 * echoed. Nothing here is markup: the caller hands it to a catalog component
 * that binds it as text.
 */
function describeUnknownNode(
  componentType: string,
  props: Readonly<Record<string, unknown>>,
): string {
  const described: string[] = [];
  const slots = new Set<string>(A2UI_NAMED_CHILD_SLOTS);
  for (const key of Object.keys(props)) {
    if (described.length >= FALLBACK_TEXT_LIMITS.props) break;
    const value = props[key];
    // A named slot holds a component ID, which is structure, not content.
    if (typeof value !== 'string' || slots.has(key)) continue;
    described.push(
      `${boundedText(key, FALLBACK_TEXT_LIMITS.propName)}: ${boundedText(value, FALLBACK_TEXT_LIMITS.propValue)}`,
    );
  }
  const type = boundedText(componentType, FALLBACK_TEXT_LIMITS.componentType);
  const summary =
    described.length === 0
      ? `The payload asked for a component named "${type}", which this catalog does not register. It carried no text to show instead.`
      : `The payload asked for a component named "${type}", which this catalog does not register. It carried this text: ${described.join('; ')}.`;
  return boundedText(summary, FALLBACK_TEXT_LIMITS.copy);
}

function sortedErrors(errors: readonly A2UIRuntimeError[]): readonly A2UIRuntimeError[] {
  return freeze(
    [...errors].sort(
      (left, right) =>
        left.path.localeCompare(right.path) ||
        left.code.localeCompare(right.code) ||
        left.message.localeCompare(right.message),
    ),
  );
}

function copyOwnMap<T>(source: Readonly<Record<string, T>>): Readonly<Record<string, T>> {
  const result = Object.create(null) as Record<string, T>;
  for (const key of Object.keys(source)) {
    Object.defineProperty(result, key, {
      value: source[key]!,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }
  return Object.freeze(result);
}

function copyCatalog(source: A2UIComponentCatalog): A2UIComponentCatalog {
  const result = Object.create(null) as Record<string, A2UIComponentDefinition>;
  for (const key of Object.keys(source)) {
    Object.defineProperty(result, key, {
      value: Object.freeze({ ...source[key]! }),
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }
  return Object.freeze(result);
}

function positiveInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive safe integer`);
  }
  return value;
}

export class A2UIRuntime {
  readonly #catalogs: A2UICatalogRegistry;
  readonly #catalogId: string;
  readonly #acceptedCatalogIds: ReadonlySet<string>;
  readonly #acceptedVersions: readonly A2UIProtocolVersion[];
  readonly #actions: Readonly<Record<string, A2UIActionHandler>>;
  readonly #actionPolicy: A2UIActionPolicy | undefined;
  readonly #functions: Readonly<Record<string, A2UIFunctionHandler>>;
  readonly #functionPolicy: A2UIFunctionPolicy | undefined;
  readonly #personalizationResolver: A2UIPersonalizationResolver | undefined;
  readonly #liveRegionOwnership: A2UILiveRegionOwnership;
  readonly #now: () => Date;
  readonly #nextActionId: () => string;
  readonly #limits: Limits;
  readonly #onUnknownComponent: A2UIUnknownComponentMode;
  readonly #surfaces = new Map<string, StoredSurface>();
  readonly #seenSurfaceIds = new Set<string>();
  readonly #seenActionIds = new Set<string>();
  readonly #pendingActions = new Map<
    string,
    {
      readonly surfaceId: string;
      readonly responsePath?: string;
      readonly expiresAt: number;
    }
  >();
  readonly #listeners = new Set<(snapshot: A2UIRuntimeSnapshot) => void>();
  readonly #errorListeners = new Set<(errors: readonly A2UIRuntimeError[]) => void>();
  readonly #actionListeners = new Set<
    (action: A2UIActionEnvelope, transportMetadata?: A2UIActionTransportMetadata) => void
  >();
  readonly #functionResponseListeners = new Set<(response: A2UIFunctionResponseEnvelope) => void>();
  #revision = 0;
  #snapshot: A2UIRuntimeSnapshot | undefined;
  #errors: readonly A2UIRuntimeError[] = freeze([]);

  constructor(options: A2UIRuntimeOptions) {
    const hasCatalog = options.catalog !== undefined;
    const hasCatalogs = options.catalogs !== undefined;
    if (hasCatalog === hasCatalogs) {
      throw new Error('provide exactly one of catalog or catalogs');
    }
    this.#catalogId = options.catalogId ?? CATALOG_ID;
    if (!this.#catalogId.trim()) throw new Error('catalogId must not be empty');
    const inputCatalogs: A2UICatalogRegistry =
      options.catalogs === undefined
        ? { [this.#catalogId]: options.catalog }
        : options.catalogs;
    if (Object.keys(inputCatalogs).length === 0) {
      throw new Error('catalogs must contain at least one catalog');
    }
    const catalogs = Object.create(null) as Record<string, A2UIComponentCatalog>;
    for (const catalogId of Object.keys(inputCatalogs)) {
      if (!catalogId.trim()) throw new Error('catalog ID must not be empty');
      const catalog = inputCatalogs[catalogId]!;
      const catalogProblems = validateA2UICatalog(catalog);
      if (catalogProblems.length > 0) {
        throw new Error(`Invalid A2UI catalog ${catalogId}:\n${catalogProblems.join('\n')}`);
      }
      for (const name of Object.keys(catalog)) {
        if (!/^(?:_|\p{ID_Start})(?:_|\p{ID_Continue})*$/u.test(name)) {
          throw new Error(`Invalid A2UI catalog component name in ${catalogId}: ${name}`);
        }
      }
      Object.defineProperty(catalogs, catalogId, {
        value: copyCatalog(catalog),
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
    this.#catalogs = Object.freeze(catalogs);
    if (!Object.hasOwn(this.#catalogs, this.#catalogId)) {
      throw new Error(`catalogId ${this.#catalogId} is not registered`);
    }
    this.#acceptedCatalogIds = new Set([
      ...Object.keys(this.#catalogs),
      ...(options.acceptedCatalogIds ?? []),
    ]);
    this.#acceptedVersions = freeze([
      ...(options.acceptedVersions ?? [DEFAULT_A2UI_PROTOCOL_VERSION, 'v0.9.1']),
    ]);
    if (this.#acceptedVersions.length === 0) throw new Error('acceptedVersions must not be empty');
    this.#actions = copyOwnMap(options.actions ?? {});
    this.#actionPolicy = options.actionPolicy;
    this.#functions = copyOwnMap(options.functions ?? {});
    this.#functionPolicy = options.functionPolicy;
    this.#personalizationResolver = options.personalizationResolver;
    this.#liveRegionOwnership = options.liveRegionOwnership ?? 'component';
    if (!['component', 'host'].includes(this.#liveRegionOwnership)) {
      throw new Error("liveRegionOwnership must be 'component' or 'host'");
    }
    this.#onUnknownComponent = options.onUnknownComponent ?? 'error';
    if (!['error', 'text-fallback'].includes(this.#onUnknownComponent)) {
      throw new Error("onUnknownComponent must be 'error' or 'text-fallback'");
    }
    this.#now = options.now ?? (() => new Date());
    let actionSequence = 0;
    this.#nextActionId = options.nextActionId ?? (() => `aui-action-${++actionSequence}`);
    this.#limits = freeze({
      surfaces: positiveInteger(options.maxSurfaces ?? 100, 'maxSurfaces'),
      components: positiveInteger(options.maxComponentsPerSurface ?? 1_000, 'maxComponentsPerSurface'),
      totalComponents: positiveInteger(options.maxTotalComponents ?? 10_000, 'maxTotalComponents'),
      treeDepth: positiveInteger(options.maxTreeDepth ?? 64, 'maxTreeDepth'),
      jsonDepth: positiveInteger(options.maxJsonDepth ?? 64, 'maxJsonDepth'),
      jsonValues: positiveInteger(options.maxJsonValues ?? 100_000, 'maxJsonValues'),
      retainedJsonValues: positiveInteger(
        options.maxRetainedJsonValues ?? 1_000_000,
        'maxRetainedJsonValues',
      ),
      retainedStringBytes: positiveInteger(
        options.maxRetainedStringBytes ?? 8_388_608,
        'maxRetainedStringBytes',
      ),
      seenSurfaceIds: positiveInteger(options.maxSeenSurfaceIds ?? 10_000, 'maxSeenSurfaceIds'),
      seenActionIds: positiveInteger(options.maxSeenActionIds ?? 100_000, 'maxSeenActionIds'),
      pendingActions: positiveInteger(options.maxPendingActions ?? 1_000, 'maxPendingActions'),
      pendingActionTtlMs: positiveInteger(options.pendingActionTtlMs ?? 300_000, 'pendingActionTtlMs'),
    });
  }

  getSnapshot(): A2UIRuntimeSnapshot {
    if (this.#snapshot !== undefined) return this.#snapshot;
    const surfaces = [...this.#surfaces.values()]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((surface) => this.#surfaceSnapshot(surface));
    this.#snapshot = freeze({ revision: this.#revision, surfaces });
    return this.#snapshot;
  }

  getErrors(): readonly A2UIRuntimeError[] {
    return this.#errors;
  }

  subscribe(listener: (snapshot: A2UIRuntimeSnapshot) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  subscribeErrors(listener: (errors: readonly A2UIRuntimeError[]) => void): () => void {
    this.#errorListeners.add(listener);
    return () => this.#errorListeners.delete(listener);
  }

  subscribeActions(
    listener: (
      action: A2UIActionEnvelope,
      transportMetadata?: A2UIActionTransportMetadata,
    ) => void,
  ): () => void {
    this.#actionListeners.add(listener);
    return () => this.#actionListeners.delete(listener);
  }

  subscribeFunctionResponses(
    listener: (response: A2UIFunctionResponseEnvelope) => void,
  ): () => void {
    this.#functionResponseListeners.add(listener);
    return () => this.#functionResponseListeners.delete(listener);
  }

  apply(input: unknown): A2UIApplyResult {
    return this.#apply(input, true);
  }

  applyAll(inputs: readonly unknown[]): readonly A2UIApplyResult[] {
    let changed = false;
    const results = inputs.map((input) => {
      const before = this.#revision;
      const result = this.#apply(input, false);
      changed ||= before !== this.#revision;
      return result;
    });
    if (changed) this.#notify();
    return freeze(results);
  }

  resolveSurface(surfaceId: string): A2UIResolvedNode | undefined {
    const surface = this.#surfaces.get(surfaceId);
    if (surface === undefined || !surface.nodes.has('root')) return undefined;
    return this.#resolveNode(surface, 'root', '/', new Set(), 0);
  }

  renderSurface(surfaceId: string): unknown {
    const surface = this.#surfaces.get(surfaceId);
    if (surface === undefined) return undefined;
    return this.#renderNode(surface, 'root', '/', new Set(), 0);
  }

  async dispatchNodeAction(
    surfaceId: string,
    componentId: string,
    eventDetail?: unknown,
  ): Promise<A2UIActionRouteResult> {
    return this.#dispatchNodeAction(surfaceId, componentId, '/', eventDetail);
  }

  async #dispatchNodeAction(
    surfaceId: string,
    componentId: string,
    basePath: string,
    eventDetail?: unknown,
  ): Promise<A2UIActionRouteResult> {
    const surface = this.#surfaces.get(surfaceId);
    if (surface === undefined) {
      return { ok: false, error: issue(new RuntimeFault('SURFACE_NOT_FOUND', '/', 'surface does not exist', surfaceId)) };
    }
    const node = surface.nodes.get(componentId);
    if (node === undefined || node.action === undefined) {
      return {
        ok: false,
        error: issue(
          new RuntimeFault(
            'ACTION_NOT_DECLARED',
            `/components/${escapePointer(componentId)}/action`,
            'component has no declarative action',
            surfaceId,
            componentId,
          ),
        ),
      };
    }
    if (node.action.kind === 'function') {
      try {
        const args = this.#resolveDynamic(
          surface,
          node.action.call.args,
          basePath,
          node.id,
          'action',
        );
        if (args === missing || !isRecord(args)) {
          throw new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, 'function arguments do not resolve');
        }
        const output = this.#invokeFunction({
          name: node.action.call.name,
          args,
          catalog: node.action.call.catalog ?? node.catalog ?? surface.catalog,
          origin: 'action',
          surfaceId,
          componentId,
          ...(node.action.call.returnType === undefined
            ? {}
            : { returnType: node.action.call.returnType }),
        });
        return { ok: true, kind: 'function', function: node.action.call.name, output };
      } catch (error) {
        const fault = error instanceof RuntimeFault
          ? error
          : new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, error instanceof Error ? error.message : 'function action failed', surfaceId, componentId);
        return { ok: false, error: issue(fault) };
      }
    }
    const handler = Object.hasOwn(this.#actions, node.action.name)
      ? this.#actions[node.action.name]
      : undefined;
    if (handler === undefined) {
      return {
        ok: false,
        error: issue(
          new RuntimeFault(
            'ACTION_NOT_ALLOWED',
            `/components/${escapePointer(componentId)}/action/event/name`,
            `action ${node.action.name} is not allowlisted`,
            surfaceId,
            componentId,
          ),
        ),
      };
    }
    try {
      const resolved = this.#resolveDynamic(surface, node.action.context, basePath, node.id, 'binding');
      const context = resolved === missing || !isRecord(resolved) ? {} : resolved;
      const safeDetail = eventDetail === undefined ? undefined : cloneJson(eventDetail, '/event', this.#limits);
      const userMessage = node.action.userMessage === undefined
        ? undefined
        : this.#resolveDynamic(surface, node.action.userMessage, basePath, node.id, 'binding');
      const now = this.#now();
      const nowMs = now.getTime();
      if (!Number.isFinite(nowMs)) {
        throw new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, 'runtime clock returned an invalid date', surfaceId, componentId);
      }
      this.#expirePendingActions(nowMs);
      const actionId = node.action.wantResponse ? this.#nextActionId() : undefined;
      if (actionId !== undefined) {
        if (!isNodeId(actionId) || this.#seenActionIds.has(actionId)) {
          throw new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, 'action ID must be new and valid', surfaceId, componentId);
        }
        if (this.#seenActionIds.size >= this.#limits.seenActionIds) {
          throw new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, 'lifetime action ID capacity is exhausted', surfaceId, componentId);
        }
        if (this.#pendingActions.size >= this.#limits.pendingActions) {
          throw new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, 'too many actions are awaiting responses', surfaceId, componentId);
        }
      }
      const envelope = createA2UIActionEnvelope({
        version: surface.version,
        name: node.action.name,
        surfaceId,
        sourceComponentId: componentId,
        timestamp: now.toISOString(),
        ...(typeof userMessage === 'string' ? { userMessage } : {}),
        context: freeze({
          ...context,
          ...(safeDetail === undefined ? {} : { event: safeDetail }),
        }),
        ...(node.action.wantResponse ? { wantResponse: true, actionId: actionId! } : {}),
      });
      const transportMetadata = surface.sendData
        ? createA2UIActionTransportMetadata({
            version: surface.version,
            surfaceId,
            dataModel: surface.data,
          })
        : undefined;
      const decision = this.#actionPolicy?.(envelope) ?? true;
      const allowed = typeof decision === 'boolean' ? decision : decision.allowed;
      if (!allowed) {
        const reason = typeof decision === 'boolean' ? 'action policy rejected the event' : decision.reason ?? 'action policy rejected the event';
        return {
          ok: false,
          error: issue(
            new RuntimeFault(
              'ACTION_REJECTED',
              `/components/${escapePointer(componentId)}/action`,
              reason,
              surfaceId,
              componentId,
            ),
          ),
        };
      }
      if (actionId !== undefined) {
        this.#seenActionIds.add(actionId);
        this.#pendingActions.set(actionId, {
          surfaceId,
          ...(node.action.responsePath === undefined
            ? {}
            : { responsePath: scopedPath(node.action.responsePath, basePath) }),
          expiresAt: nowMs + this.#limits.pendingActionTtlMs,
        });
      }
      for (const listener of this.#actionListeners) {
        try {
          listener(envelope, transportMetadata);
        } catch {
          // A subscriber is observational. It cannot change routing or starve later subscribers.
        }
      }
      try {
        const output = await handler(envelope);
        return {
          ok: true,
          kind: 'event',
          envelope,
          ...(transportMetadata === undefined ? {} : { transportMetadata }),
          output,
        };
      } catch (error) {
        if (actionId !== undefined) this.#pendingActions.delete(actionId);
        throw error;
      }
    } catch (error) {
      const fault =
        error instanceof RuntimeFault
          ? error
          : new RuntimeFault(
              'ACTION_REJECTED',
              `/components/${escapePointer(componentId)}/action`,
              error instanceof Error ? error.message : 'action handler failed',
              surfaceId,
              componentId,
            );
      return { ok: false, error: issue(fault) };
    }
  }

  #nodeCatalog(surface: StoredSurface, componentId: string | undefined): string {
    if (componentId === undefined) return surface.catalog;
    return surface.nodes.get(componentId)?.catalog ?? surface.catalog;
  }

  #resolveDynamic(
    surface: StoredSurface,
    value: unknown,
    basePath: string,
    componentId: string | undefined,
    origin: A2UIFunctionInvocation['origin'],
  ): unknown | typeof missing {
    return resolveValue(value, surface.data, basePath, (call) => {
      if (call.name === '@index') {
        const segments = parsePointer(basePath);
        const index = Number(segments.at(-1));
        if (!Number.isSafeInteger(index)) return missing;
        const offset = call.args.offset ?? 0;
        if (typeof offset !== 'number' || !Number.isFinite(offset)) return missing;
        return index + offset;
      }
      try {
        return this.#invokeFunction({
          name: call.name,
          args: call.args,
          catalog: call.catalog ?? this.#nodeCatalog(surface, componentId),
          origin,
          surfaceId: surface.id,
          ...(componentId === undefined ? {} : { componentId }),
          ...(call.returnType === undefined ? {} : { returnType: call.returnType }),
        });
      } catch {
        return missing;
      }
    });
  }

  #invokeFunction(invocation: A2UIFunctionInvocation): unknown {
    if (invocation.catalog !== this.#catalogId && !this.#acceptedCatalogIds.has(invocation.catalog)) {
      throw new RuntimeFault('CATALOG_NOT_ALLOWED', '/function/catalog', 'function catalog is not mapped');
    }
    const handler = Object.hasOwn(this.#functions, invocation.name)
      ? this.#functions[invocation.name]
      : undefined;
    if (handler === undefined) {
      throw new RuntimeFault('ACTION_NOT_ALLOWED', '/function/call', `function ${invocation.name} is not allowlisted`);
    }
    const decision = this.#functionPolicy?.(invocation) ?? true;
    const allowed = typeof decision === 'boolean' ? decision : decision.allowed;
    if (!allowed) {
      throw new RuntimeFault(
        'ACTION_REJECTED',
        '/function/call',
        typeof decision === 'boolean' ? 'function policy rejected the call' : decision.reason ?? 'function policy rejected the call',
      );
    }
    const output = handler(freeze({ ...invocation }));
    if (output instanceof Promise) {
      throw new RuntimeFault('ACTION_REJECTED', '/function/call', 'asynchronous renderer functions are not valid in synchronous bindings');
    }
    return output === undefined ? undefined : cloneJson(output, '/function/result', this.#limits);
  }

  #expirePendingActions(nowMs: number): void {
    for (const [actionId, pending] of this.#pendingActions) {
      if (pending.expiresAt <= nowMs) this.#pendingActions.delete(actionId);
    }
  }

  #apply(input: unknown, notify: boolean): A2UIApplyResult {
    let safeInput: unknown;
    try {
      safeInput = cloneJson(input, '', this.#limits);
    } catch (error) {
      const fault =
        error instanceof RuntimeFault
          ? error
          : new RuntimeFault('INVALID_JSON', '/', 'payload must be JSON');
      const errors = sortedErrors([issue(fault)]);
      this.#recordErrors(errors);
      return { ok: false, snapshot: this.getSnapshot(), errors };
    }
    const parsed = parseA2UIMessage(safeInput, this.#acceptedVersions);
    if (!parsed.success) {
      const errors = sortedErrors(
        parsed.problems.map((problem) =>
          issue(new RuntimeFault('INVALID_MESSAGE', problem.path, problem.message)),
        ),
      );
      this.#recordErrors(errors);
      return { ok: false, snapshot: this.getSnapshot(), errors };
    }
    try {
      const changed = this.#applyOperation(parsed.operation);
      if (changed) {
        this.#revision += 1;
        this.#snapshot = undefined;
      }
      this.#recordErrors([]);
      if (notify && changed) this.#notify();
      return { ok: true, snapshot: this.getSnapshot() };
    } catch (error) {
      const fault =
        error instanceof RuntimeFault
          ? error
          : new RuntimeFault('INVALID_MESSAGE', '/', error instanceof Error ? error.message : 'invalid message');
      const errors = sortedErrors([issue(fault)]);
      this.#recordErrors(errors);
      return { ok: false, snapshot: this.getSnapshot(), errors };
    }
  }

  #applyOperation(operation: A2UIRuntimeOperation): boolean {
    if (operation.kind === 'create') {
      if (this.#seenSurfaceIds.has(operation.surfaceId)) {
        throw new RuntimeFault('SURFACE_EXISTS', '/', 'surface ID was already used during this runtime lifetime', operation.surfaceId);
      }
      if (this.#seenSurfaceIds.size >= this.#limits.seenSurfaceIds) {
        throw new RuntimeFault('SURFACE_LIMIT', '/', 'lifetime surface ID capacity is exhausted', operation.surfaceId);
      }
      if (this.#surfaces.size >= this.#limits.surfaces) {
        throw new RuntimeFault('SURFACE_LIMIT', '/', `runtime exceeds ${this.#limits.surfaces} surfaces`, operation.surfaceId);
      }
      const catalog = operation.catalog ?? this.#catalogId;
      this.#assertCatalog(catalog, operation.surfaceId);
      const data = cloneRecord(operation.data, '/dataModel', this.#limits);
      const nodes = this.#prepareNodes(
        operation.nodes,
        data,
        operation.surfaceId,
        catalog,
        operation.version,
        new Map(),
      );
      const candidate = freeze({
        id: operation.surfaceId,
        version: operation.version,
        catalog,
        sendData: operation.sendData,
        ...(operation.theme === undefined ? {} : { theme: cloneJson(operation.theme, '/theme', this.#limits) }),
        nodes,
        data,
      });
      this.#assertAggregateBudget(candidate);
      this.#seenSurfaceIds.add(operation.surfaceId);
      this.#surfaces.set(operation.surfaceId, candidate);
      return true;
    }

    if (operation.kind === 'call') {
      const output = this.#invokeFunction({
        name: operation.call.name,
        args: operation.call.args,
        catalog: operation.call.catalog ?? this.#catalogId,
        origin: 'agent',
      });
      if (operation.wantResponse) {
        if (output === undefined) {
          throw new RuntimeFault('ACTION_REJECTED', '/callFunction', 'a requested function response must contain a JSON value');
        }
        const response = createA2UIFunctionResponseEnvelope({
          functionCallId: operation.functionCallId,
          call: operation.call.name,
          value: output,
        });
        for (const listener of this.#functionResponseListeners) {
          try { listener(response); } catch { /* observers cannot alter execution */ }
        }
      }
      return false;
    }

    if (operation.kind === 'action-response') {
      const nowMs = this.#now().getTime();
      if (Number.isFinite(nowMs)) this.#expirePendingActions(nowMs);
      const pending = this.#pendingActions.get(operation.actionId);
      if (pending === undefined) {
        throw new RuntimeFault('INVALID_MESSAGE', '/actionId', 'action response does not match a pending action');
      }
      const surface = this.#surfaces.get(pending.surfaceId);
      if (surface === undefined) {
        throw new RuntimeFault('SURFACE_NOT_FOUND', '/actionId', 'action surface no longer exists', pending.surfaceId);
      }
      if (operation.error !== undefined || pending.responsePath === undefined) {
        this.#pendingActions.delete(operation.actionId);
        return false;
      }
      const cloned = cloneJson(operation.value, `/actionResponse/value`, this.#limits);
      const data = setPointer(surface.data, pending.responsePath, cloned, false);
      const candidate = freeze({ ...surface, data });
      this.#assertAggregateBudget(candidate, surface.id);
      this.#surfaces.set(surface.id, candidate);
      this.#pendingActions.delete(operation.actionId);
      return true;
    }

    const surface = this.#surfaces.get(operation.surfaceId);
    if (surface === undefined) {
      throw new RuntimeFault('SURFACE_NOT_FOUND', '/', 'surface does not exist', operation.surfaceId);
    }
    if (surface.version !== operation.version) {
      throw new RuntimeFault('INVALID_MESSAGE', '/version', 'message version does not match surface', operation.surfaceId);
    }
    if (operation.kind === 'delete') {
      this.#surfaces.delete(operation.surfaceId);
      for (const [actionId, pending] of this.#pendingActions) {
        if (pending.surfaceId === operation.surfaceId) this.#pendingActions.delete(actionId);
      }
      return true;
    }
    if (operation.kind === 'nodes') {
      const nodes = this.#prepareNodes(
        operation.nodes,
        surface.data,
        operation.surfaceId,
        surface.catalog,
        surface.version,
        surface.nodes,
      );
      const candidate = freeze({ ...surface, nodes });
      this.#assertAggregateBudget(candidate, surface.id);
      this.#surfaces.set(operation.surfaceId, candidate);
      return true;
    }
    const cloned = operation.delete
      ? undefined
      : cloneJson(operation.value, `/dataModel${operation.path === '/' ? '' : operation.path}`, this.#limits);
    const data = setPointer(surface.data, operation.path, cloned, operation.delete);
    const candidate = freeze({ ...surface, data });
    this.#assertAggregateBudget(candidate, surface.id);
    this.#surfaces.set(operation.surfaceId, candidate);
    return true;
  }

  #assertAggregateBudget(candidate: StoredSurface, replacingId?: string): void {
    let components = candidate.nodes.size;
    let retainedValues = this.#surfaceRetainedValues(candidate);
    let retainedStringBytes = this.#surfaceRetainedStringBytes(candidate);
    for (const surface of this.#surfaces.values()) {
      if (surface.id === replacingId) continue;
      components += surface.nodes.size;
      retainedValues += this.#surfaceRetainedValues(surface);
      retainedStringBytes += this.#surfaceRetainedStringBytes(surface);
    }
    if (components > this.#limits.totalComponents) {
      throw new RuntimeFault('COMPONENT_LIMIT', '/components', `runtime exceeds ${this.#limits.totalComponents} retained components`, candidate.id);
    }
    if (retainedValues > this.#limits.retainedJsonValues) {
      throw new RuntimeFault('RETAINED_VALUE_LIMIT', '/', `runtime exceeds ${this.#limits.retainedJsonValues} retained JSON values`, candidate.id);
    }
    if (retainedStringBytes > this.#limits.retainedStringBytes) {
      throw new RuntimeFault(
        'RETAINED_STRING_LIMIT',
        '/',
        `runtime exceeds ${this.#limits.retainedStringBytes} retained UTF-8 string bytes`,
        candidate.id,
      );
    }
  }

  #surfaceRetainedValues(surface: StoredSurface): number {
    let total = countJsonValues(surface.data) + countJsonValues(surface.theme);
    for (const node of surface.nodes.values()) {
      total += countJsonValues(node.props);
      total += countJsonValues(node.accessibility);
      total += countJsonValues(node.action);
      total += countJsonValues(node.slots);
    }
    return total;
  }

  #surfaceRetainedStringBytes(surface: StoredSurface): number {
    let total =
      utf8ByteLength(surface.id) +
      utf8ByteLength(surface.version) +
      utf8ByteLength(surface.catalog) +
      countJsonStringBytes(surface.data) +
      countJsonStringBytes(surface.theme);
    for (const [id, node] of surface.nodes) {
      total +=
        utf8ByteLength(id) +
        utf8ByteLength(node.id) +
        utf8ByteLength(node.type) +
        countJsonStringBytes(node.catalog) +
        countJsonStringBytes(node.fallbackFor) +
        countJsonStringBytes(node.props) +
        countJsonStringBytes(node.accessibility) +
        countJsonStringBytes(node.child) +
        countJsonStringBytes(node.children) +
        countJsonStringBytes(node.action) +
        countJsonStringBytes(node.slots);
    }
    return total;
  }

  #assertCatalog(catalog: string, surfaceId: string): A2UIComponentCatalog {
    const definitions = Object.hasOwn(this.#catalogs, catalog)
      ? this.#catalogs[catalog]
      : undefined;
    if (definitions === undefined) {
      throw new RuntimeFault(
        'CATALOG_NOT_ALLOWED',
        '/catalog',
        `catalog ${catalog} is not allowlisted`,
        surfaceId,
      );
    }
    return definitions;
  }

  #prepareNodes(
    inputs: readonly A2UIRuntimeNodeInput[],
    data: Readonly<Record<string, unknown>>,
    surfaceId: string,
    surfaceCatalog: string,
    version: A2UIProtocolVersion,
    previous: ReadonlyMap<string, StoredNode>,
  ): Map<string, StoredNode> {
    const next = new Map(previous);
    const incoming = new Set<string>();
    for (const input of inputs) {
      if (incoming.has(input.id)) {
        throw new RuntimeFault(
          'DUPLICATE_COMPONENT',
          `/components/${escapePointer(input.id)}`,
          'component ID is duplicated in the update',
          surfaceId,
          input.id,
        );
      }
      incoming.add(input.id);
      next.set(input.id, this.#prepareNode(input, data, surfaceId, surfaceCatalog, version));
    }
    if (next.size > this.#limits.components) {
      throw new RuntimeFault(
        'COMPONENT_LIMIT',
        '/components',
        `surface exceeds ${this.#limits.components} components`,
        surfaceId,
      );
    }
    return next;
  }

  /**
   * The degraded stand-in for a component this catalog does not register.
   *
   * Returns `undefined` — meaning "fail closed, as before" — unless the host
   * opted into `text-fallback` AND the surface's own catalog registers a
   * `HonestState` whose schema accepts the substituted props. `HonestState` is
   * the entry for this because its whole subject is a reading that could not be
   * taken: `status: 'unavailable'` says the thing exists and could not be read,
   * which is exactly the truth about an unregistered component, and it is a
   * leaf (`acceptsChildren: false`), so the unknown node's subtree has nowhere
   * to go. `EmptyState` would assert the opposite — that there is nothing here
   * — which is the dishonest reading this catalog exists to prevent.
   *
   * Everything else the unknown node carried is dropped, not translated: no
   * children, no slots, no action, no accessibility, no per-component catalog
   * override. Only literal strings survive, as text.
   */
  #fallbackNode(
    input: A2UIRuntimeNodeInput,
    path: string,
    catalog: A2UIComponentCatalog,
  ): StoredNode | undefined {
    if (this.#onUnknownComponent !== 'text-fallback') return undefined;
    const fallback = Object.hasOwn(catalog, FALLBACK_COMPONENT)
      ? catalog[FALLBACK_COMPONENT]
      : undefined;
    if (fallback === undefined) return undefined;
    const original = cloneRecord(input.props, `${path}/props`, this.#limits);
    const props = freeze({
      label: boundedText(`Unsupported component: ${input.type}`, FALLBACK_TEXT_LIMITS.label),
      state: 'ready',
      status: 'unavailable',
      unavailableCopy: describeUnknownNode(input.type, original),
    });
    if (!fallback.props.safeParse(props).success) return undefined;
    return freeze({
      id: input.id,
      type: FALLBACK_COMPONENT,
      fallbackFor: boundedText(input.type, FALLBACK_TEXT_LIMITS.componentType),
      props,
      slots: freeze({}),
    });
  }

  #componentCatalog(
    input: A2UIRuntimeNodeInput, surfaceCatalog: string, version: A2UIProtocolVersion,
    surfaceId: string, path: string,
  ): string {
    if (input.catalog !== undefined && (version === 'v0.9' || version === 'v0.9.1')) {
      throw new RuntimeFault(
        'CATALOG_NOT_ALLOWED',
        `${path}/catalogId`,
        'per-component catalogId requires protocol v1.0',
        surfaceId,
        input.id,
      );
    }
    if (version !== '1.0' && input.catalog !== undefined && input.catalog !== surfaceCatalog) {
      throw new RuntimeFault(
        'CATALOG_NOT_ALLOWED',
        `${path}/catalogId`,
        'per-component catalog overrides require a separately mapped catalog',
        surfaceId,
        input.id,
      );
    }
    return input.catalog ?? surfaceCatalog;
  }

  #prepareNode(
    input: A2UIRuntimeNodeInput,
    data: Readonly<Record<string, unknown>>,
    surfaceId: string,
    surfaceCatalog: string,
    version: A2UIProtocolVersion,
  ): StoredNode {
    const path = `/components/${escapePointer(input.id)}`;
    const catalogId = this.#componentCatalog(input, surfaceCatalog, version, surfaceId, path);
    const catalogOverride = catalogId === surfaceCatalog ? {} : { catalog: catalogId };
    const catalog = this.#assertCatalog(catalogId, surfaceId);
    const definition = Object.hasOwn(catalog, input.type)
      ? catalog[input.type]
      : undefined;
    if (definition === undefined) {
      const fallback = this.#fallbackNode(input, path, catalog);
      if (fallback !== undefined) return freeze({ ...fallback, ...catalogOverride });
      throw new RuntimeFault(
        'INVALID_COMPONENT',
        `${path}/component`,
        `component ${input.type} is not registered`,
        surfaceId,
        input.id,
      );
    }
    const props: Record<string, unknown> = {
      ...cloneRecord(input.props, `${path}/props`, this.#limits),
    };
    assertDynamicVersion(props, version, path);
    assertDynamicVersion(input.accessibility, version, `${path}/accessibility`);
    const allowedProps = new Set(Object.keys(definition.props.shape));
    for (const slot of Object.keys(input.slots)) {
      if (!allowedProps.has(slot)) delete props[slot];
    }
    const unknown = Object.keys(props).filter((key) => !allowedProps.has(key));
    if (unknown.length > 0) {
      throw new RuntimeFault(
        'INVALID_COMPONENT',
        `${path}/${escapePointer(unknown.sort()[0]!)}`,
        `unknown prop ${unknown.sort()[0]}`,
        surfaceId,
        input.id,
      );
    }
    const validationInput = resolveForValidation(props, data, '/');
    const result = definition.props.safeParse(validationInput.value);
    if (!result.success) {
      const first = result.error.issues.find(
        (entry) => !issueTouchesDynamic(entry.path, validationInput.dynamicPaths),
      );
      if (first !== undefined) {
        throw new RuntimeFault(
          'INVALID_COMPONENT',
          `${path}/${first.path.map(String).map(escapePointer).join('/')}`,
          first.message,
          surfaceId,
          input.id,
        );
      }
    }
    const child =
      input.child === undefined
        ? undefined
        : isNodeId(input.child)
          ? input.child
          : (() => {
              throw new RuntimeFault('INVALID_COMPONENT', `${path}/child`, 'child must be a component ID');
            })();
    const slots: Record<string, StoredSlot> = {};
    for (const [slot, value] of Object.entries(input.slots)) {
      if (allowedProps.has(slot)) continue;
      slots[slot] = parseSlot(value, `${path}/${escapePointer(slot)}`);
    }
    if (
      !definition.acceptsChildren &&
      (child !== undefined || input.children !== undefined || Object.keys(slots).length > 0)
    ) {
      throw new RuntimeFault(
        'INVALID_COMPONENT',
        `${path}/children`,
        `component ${input.type} does not accept declarative children`,
        surfaceId,
        input.id,
      );
    }
    const action = parseAction(input.action, `${path}/action`, this.#limits, version);
    if (
      action?.kind === 'function' &&
      action.call.catalog !== undefined &&
      action.call.catalog !== catalogId
    ) {
      throw new RuntimeFault(
        'CATALOG_NOT_ALLOWED',
        `${path}/action/functionCall/catalogId`,
        'function catalog override is not mapped for this surface',
        surfaceId,
        input.id,
      );
    }
    return freeze({
      id: input.id,
      type: input.type,
      ...catalogOverride,
      props,
      ...(input.accessibility === undefined
        ? {}
        : { accessibility: parseAccessibility(input.accessibility, `${path}/accessibility`, this.#limits)! }),
      ...(child === undefined ? {} : { child }),
      ...(input.children === undefined
        ? {}
        : { children: parseChildren(input.children, `${path}/children`)! }),
      slots: freeze(slots),
      ...(action === undefined ? {} : { action }),
    });
  }

  #surfaceSnapshot(surface: StoredSurface): A2UISurfaceSnapshot {
    const nodes = [...surface.nodes.values()]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((node) => freeze({ ...node }));
    return freeze({
      id: surface.id,
      version: surface.version,
      catalog: surface.catalog,
      sendData: surface.sendData,
      ...(surface.theme === undefined ? {} : { theme: surface.theme }),
      data: surface.data,
      nodes,
      errors: this.#surfaceErrors(surface),
    });
  }

  #surfaceErrors(surface: StoredSurface): readonly A2UIRuntimeError[] {
    const errors: A2UIRuntimeError[] = [];
    const basePaths = this.#nodeBasePaths(surface);
    if (!surface.nodes.has('root')) {
      errors.push(
        issue(new RuntimeFault('MISSING_ROOT', '/components/root', 'surface has not received a root component', surface.id)),
      );
    }
    for (const node of [...surface.nodes.values()].sort((a, b) => a.id.localeCompare(b.id))) {
      if (node.fallbackFor !== undefined) {
        // The degraded node renders, but the payload's mistake is never
        // swallowed: the diagnostic rides every snapshot the host reads.
        errors.push(
          issue(
            new RuntimeFault(
              'INVALID_COMPONENT',
              `/components/${escapePointer(node.id)}/component`,
              `component ${node.fallbackFor} is not registered; a text fallback was rendered instead`,
              surface.id,
              node.id,
            ),
          ),
        );
      }
      const contexts = basePaths.get(node.id) ?? new Set(['/']);
      for (const basePath of contexts) {
        const resolved = resolveValue(node.props, surface.data, basePath, () => missing);
        if (resolved === missing) {
          if (!containsFunctionCall(node.props)) {
            errors.push(
              issue(
                new RuntimeFault(
                  'INVALID_COMPONENT',
                  `/components/${escapePointer(node.id)}/props`,
                  'a data binding path does not resolve',
                  surface.id,
                  node.id,
                ),
              ),
            );
          }
        } else {
          const result = this.#catalogs[node.catalog ?? surface.catalog]![node.type]!.props.safeParse(resolved);
          if (!result.success) {
            for (const validation of result.error.issues) {
              errors.push(
                issue(
                  new RuntimeFault(
                    'INVALID_COMPONENT',
                    `/components/${escapePointer(node.id)}/${validation.path.map(String).map(escapePointer).join('/')}`,
                    validation.message,
                    surface.id,
                    node.id,
                  ),
                ),
              );
            }
          }
        }
      }
      for (const child of this.#childReferences(node, surface.data, '/')) {
        if (!surface.nodes.has(child.id)) {
          errors.push(
            issue(
              new RuntimeFault(
                'MISSING_CHILD',
                `/components/${escapePointer(node.id)}/${child.field}`,
                `child ${child.id} has not been received`,
                surface.id,
                node.id,
              ),
            ),
          );
        }
      }
    }
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (id: string, depth: number): void => {
      if (visiting.has(id)) {
        errors.push(
          issue(
            new RuntimeFault(
              'CYCLIC_CHILDREN',
              `/components/${escapePointer(id)}`,
              'component graph contains a cycle',
              surface.id,
              id,
            ),
          ),
        );
        return;
      }
      if (visited.has(id)) return;
      if (depth > this.#limits.treeDepth) {
        errors.push(
          issue(
            new RuntimeFault(
              'MAX_DEPTH',
              `/components/${escapePointer(id)}`,
              `component graph exceeds depth ${this.#limits.treeDepth}`,
              surface.id,
              id,
            ),
          ),
        );
        return;
      }
      const node = surface.nodes.get(id);
      if (node === undefined) return;
      visiting.add(id);
      for (const child of this.#childReferences(node, surface.data, '/')) visit(child.id, depth + 1);
      visiting.delete(id);
      visited.add(id);
    };
    for (const id of [...surface.nodes.keys()].sort()) visit(id, 0);
    return sortedErrors(errors);
  }

  #nodeBasePaths(surface: StoredSurface): Map<string, Set<string>> {
    const result = new Map<string, Set<string>>();
    const seen = new Set<string>();
    const visit = (id: string, basePath: string, depth: number): void => {
      if (depth > this.#limits.treeDepth) return;
      const key = `${id}\u0000${basePath}`;
      if (seen.has(key)) return;
      seen.add(key);
      const node = surface.nodes.get(id);
      if (node === undefined) return;
      const paths = result.get(id) ?? new Set<string>();
      paths.add(basePath);
      result.set(id, paths);
      for (const child of this.#childReferences(node, surface.data, basePath)) {
        visit(child.id, child.basePath, depth + 1);
      }
    };
    visit('root', '/', 0);
    return result;
  }

  #resolveAccessibility(
    surface: StoredSurface,
    node: StoredNode,
    basePath: string,
  ): Readonly<Record<string, unknown>> {
    if (node.accessibility === undefined) return freeze({});
    const resolved = this.#resolveDynamic(
      surface,
      node.accessibility,
      basePath,
      node.id,
      'binding',
    );
    if (resolved === missing || !isRecord(resolved)) return freeze({});
    const result: Record<string, unknown> = {};
    if (typeof resolved.label === 'string') result.label = resolved.label;
    if (typeof resolved.description === 'string') result.description = resolved.description;
    if (typeof resolved.hidden === 'boolean') result.hidden = resolved.hidden;
    if (['off', 'polite', 'assertive'].includes(String(resolved.live))) result.live = resolved.live;
    return freeze(result);
  }

  #renderContext(
    surface: StoredSurface,
    node: StoredNode,
    basePath: string,
  ): A2UIRenderContext {
    const accessibility = this.#resolveAccessibility(surface, node, basePath);
    const attributes: Record<string, string> = {};
    if (typeof accessibility.label === 'string') attributes['aria-label'] = accessibility.label;
    if (typeof accessibility.description === 'string') {
      attributes['aria-description'] = accessibility.description;
    }
    if (typeof accessibility.hidden === 'boolean') {
      attributes['aria-hidden'] = String(accessibility.hidden);
    }
    if (typeof accessibility.live === 'string') attributes['aria-live'] = accessibility.live;
    return freeze({
      surfaceId: surface.id,
      componentId: node.id,
      basePath,
      ...(surface.theme === undefined ? {} : { theme: surface.theme }),
      personalization: this.#resolvePersonalization(surface, node, basePath),
      accessibility,
      attributes: freeze(attributes),
      liveRegionMode: this.#liveRegionOwnership === 'host' ? 'delegated' : 'standalone',
    });
  }

  #resolvePersonalization(
    surface: StoredSurface,
    node: StoredNode,
    basePath: string,
  ): Readonly<Record<string, unknown>> {
    const schema = this.#catalogs[node.catalog ?? surface.catalog]?.[node.type]?.personalization;
    if (schema === undefined || schema === null) return freeze({});

    let preference: Readonly<Record<string, unknown>> | undefined;
    try {
      preference = this.#personalizationResolver?.(
        freeze({
          surfaceId: surface.id,
          componentId: node.id,
          componentType: node.type,
          catalogId: node.catalog ?? surface.catalog,
          basePath,
        }),
      );
    } catch {
      // A preference provider cannot make an otherwise valid surface unrenderable.
    }

    const resolved = schema.safeParse(preference ?? {});
    if (resolved.success && isRecord(resolved.data)) return freeze(resolved.data);

    const defaults = schema.safeParse({});
    return defaults.success && isRecord(defaults.data) ? freeze(defaults.data) : freeze({});
  }

  #childReferences(
    node: StoredNode,
    data: Readonly<Record<string, unknown>>,
    basePath: string,
  ): readonly { readonly id: string; readonly field: string; readonly basePath: string }[] {
    const references: { id: string; field: string; basePath: string }[] = [];
    if (node.child !== undefined) references.push({ id: node.child, field: 'child', basePath });
    if (Array.isArray(node.children)) {
      for (const id of node.children) references.push({ id, field: 'children', basePath });
    } else if (node.children !== undefined && isChildTemplate(node.children)) {
      const collectionPath = scopedPath(node.children.path, basePath);
      const collection = readPointer(data, collectionPath);
      if (Array.isArray(collection)) {
        for (let index = 0; index < collection.length; index += 1) {
          references.push({
            id: node.children.componentId,
            field: 'children',
            basePath: `${collectionPath}/${index}`,
          });
        }
      }
    }
    for (const [field, slot] of Object.entries(node.slots)) {
      if (typeof slot === 'string') references.push({ id: slot, field, basePath });
      else if (Array.isArray(slot)) {
        for (const id of slot) references.push({ id, field, basePath });
      } else if (isChildTemplate(slot)) {
        const collectionPath = scopedPath(slot.path, basePath);
        const collection = readPointer(data, collectionPath);
        if (Array.isArray(collection)) {
          for (let index = 0; index < collection.length; index += 1) {
            references.push({ id: slot.componentId, field, basePath: `${collectionPath}/${index}` });
          }
        }
      }
    }
    return references;
  }

  #resolveNode(
    surface: StoredSurface,
    id: string,
    basePath: string,
    ancestors: Set<string>,
    depth: number,
  ): A2UIResolvedNode | undefined {
    if (depth > this.#limits.treeDepth || ancestors.has(id)) return undefined;
    const node = surface.nodes.get(id);
    if (node === undefined) return undefined;
    ancestors.add(id);
    const resolvedProps = this.#resolveDynamic(surface, node.props, basePath, node.id, 'binding');
    const children: A2UIResolvedNode[] = [];
    for (const reference of this.#childReferences(node, surface.data, basePath)) {
      const child = this.#resolveNode(surface, reference.id, reference.basePath, ancestors, depth + 1);
      if (child !== undefined) children.push(child);
    }
    ancestors.delete(id);
    return freeze({
      id: node.id,
      type: node.type,
      basePath,
      props: isRecord(resolvedProps) ? resolvedProps : {},
      ...(node.accessibility === undefined
        ? {}
        : { accessibility: this.#resolveAccessibility(surface, node, basePath) }),
      children,
    });
  }

  #renderNode(
    surface: StoredSurface,
    id: string,
    basePath: string,
    ancestors: Set<string>,
    depth: number,
  ): unknown {
    if (depth > this.#limits.treeDepth || ancestors.has(id)) return undefined;
    const node = surface.nodes.get(id);
    if (node === undefined) return undefined;
    const definition = this.#catalogs[node.catalog ?? surface.catalog]?.[node.type];
    if (definition === undefined) return undefined;
    const resolved = this.#resolveDynamic(surface, node.props, basePath, node.id, 'binding');
    if (!isRecord(resolved) || !definition.props.safeParse(resolved).success) return undefined;
    ancestors.add(id);
    const renderReference = (fieldOrId: string, overrideBasePath?: string): unknown => {
      let references: readonly { id: string; field: string; basePath: string }[];
      if (fieldOrId === 'child' || fieldOrId === 'children' || Object.hasOwn(node.slots, fieldOrId)) {
        references = this.#childReferences(node, surface.data, basePath).filter(
          (reference) => reference.field === fieldOrId,
        );
      } else {
        references = [{ id: fieldOrId, field: fieldOrId, basePath: overrideBasePath ?? basePath }];
      }
      const outputs = references
        .map((reference) =>
          this.#renderNode(
            surface,
            reference.id,
            overrideBasePath ?? reference.basePath,
            ancestors,
            depth + 1,
          ),
        )
        .filter((output) => output !== undefined);
      return outputs.length <= 1 ? outputs[0] : outputs;
    };
    try {
      return definition.render({
        props: resolved,
        children: renderReference,
        context: this.#renderContext(surface, node, basePath),
        dispatch: (detail) => {
          void this.#dispatchNodeAction(surface.id, node.id, basePath, detail);
        },
      });
    } finally {
      ancestors.delete(id);
    }
  }

  #recordErrors(errors: readonly A2UIRuntimeError[]): void {
    this.#errors = sortedErrors(errors);
    for (const listener of this.#errorListeners) {
      try {
        listener(this.#errors);
      } catch {
        // Error observers cannot convert a valid operation into a failed one.
      }
    }
  }

  #notify(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.#listeners) {
      try {
        listener(snapshot);
      } catch {
        // Store observers are isolated so every subscriber sees the same committed snapshot.
      }
    }
  }
}

export function createA2UIRuntime(options: A2UIRuntimeOptions): A2UIRuntime {
  return new A2UIRuntime(options);
}
