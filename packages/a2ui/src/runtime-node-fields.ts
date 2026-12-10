import type { A2UIProtocolVersion } from './protocol.js';
import type { A2UIRuntimeAction } from './runtime.js';
import { cloneJson, cloneRecord, escapePointer, freeze, isBinding, isFunctionCall, isNodeId, isRecord, parsePointer, RuntimeFault, type JsonLimits } from './runtime-values.js';

export type StoredChildren = readonly string[] | { readonly componentId: string; readonly path: string };
export type StoredSlot = string | StoredChildren;

export function assertDynamicVersion(
  value: unknown,
  version: A2UIProtocolVersion,
  path: string,
): void {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      assertDynamicVersion(entry, version, `${path}/${index}`);
    });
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

export function parseAction(
  value: unknown,
  path: string,
  limits: JsonLimits,
  version: A2UIProtocolVersion,
): A2UIRuntimeAction | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    throw new RuntimeFault('INVALID_COMPONENT', path, 'action must be a declarative object');
  }
  const keys = Object.keys(value);
  const key = keys.at(0);
  if (keys.length !== 1 || (key !== 'event' && key !== 'functionCall')) {
    throw new RuntimeFault('INVALID_COMPONENT', path, 'action contains unsupported executable fields');
  }
  return key === 'functionCall'
    ? parseFunctionAction(value.functionCall, path, limits, version)
    : parseEventAction(value.event, path, limits, version);
}

function parseFunctionAction(value: unknown, path: string, limits: JsonLimits, version: A2UIProtocolVersion): A2UIRuntimeAction {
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

function parseEventAction(input: unknown, path: string, limits: JsonLimits, version: A2UIProtocolVersion): A2UIRuntimeAction {
  const event = readEventFields(input, path, version);
  assertDynamicVersion(event.context, version, `${path}/event/context`);
  const userMessage = parseUserMessage(event.userMessage, path, limits, version);
  const response = readEventResponse(event, path);
  return freeze({
    kind: 'event',
    name: event.name,
    context: cloneRecord(event.context ?? {}, `${path}/event/context`, limits),
    ...(userMessage === undefined ? {} : { userMessage }),
    ...response,
  });
}

function readEventFields(event: unknown, path: string, version: A2UIProtocolVersion) {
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
  return {
    name: event.name, context: event.context, userMessage: event.userMessage,
    wantResponse: event.wantResponse, responsePath: event.responsePath,
  };
}

function readEventResponse(
  event: { readonly wantResponse: unknown; readonly responsePath: unknown }, path: string,
) {
  if (event.wantResponse !== undefined && typeof event.wantResponse !== 'boolean') {
    throw new RuntimeFault('INVALID_COMPONENT', `${path}/event/wantResponse`, 'must be boolean');
  }
  if (event.responsePath !== undefined) {
    if (typeof event.responsePath !== 'string') {
      throw new RuntimeFault('INVALID_COMPONENT', `${path}/event/responsePath`, 'must be a JSON Pointer');
    }
    parsePointer(event.responsePath);
  }
  return {
    wantResponse: event.wantResponse ?? false,
    ...(event.responsePath === undefined ? {} : { responsePath: event.responsePath }),
  };
}

function parseUserMessage(value: unknown, path: string, limits: JsonLimits, version: A2UIProtocolVersion) {
  if (value === undefined) return undefined;
  const field = `${path}/event/userMessage`;
  assertDynamicVersion(value, version, field);
  if (typeof value !== 'string' && !isBinding(value) && !isFunctionCall(value)) {
    throw new RuntimeFault('INVALID_COMPONENT', field, 'must resolve to a string');
  }
  return cloneJson(value, field, limits);
}

export function parseChildren(value: unknown, path: string): StoredChildren {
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

export function parseSlot(value: unknown, path: string): StoredSlot {
  if (isNodeId(value)) return value;
  return parseChildren(value, path);
}

export function parseAccessibility(
  value: unknown,
  path: string,
  limits: JsonLimits,
): Readonly<Record<string, unknown>> | undefined {
  if (value === undefined) return undefined;
  const cloned = cloneRecord(value, path, limits);
  const allowed = new Set(['label', 'description', 'live', 'hidden']);
  const extra = Object.keys(cloned).find((key) => !allowed.has(key));
  if (extra !== undefined) {
    throw new RuntimeFault('INVALID_COMPONENT', `${path}/${escapePointer(extra)}`, 'unknown accessibility field');
  }
  const textFields = [['label', cloned.label], ['description', cloned.description]] as const;
  for (const [field, entry] of textFields) {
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
