import { cloneJsonObject, isJsonObject, type ProtocolLimits } from './protocol.js';
import {
  CapabilityUnavailableError,
  ProtocolError,
  type ContentBlock,
  type JsonObject,
  type SupportedContentBlockModalities,
} from './types.js';

export function assertTimeout(value: number | undefined, fallback: number): number {
  const timeout = value ?? fallback;
  if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 300_000) {
    throw new ProtocolError('Request timeout must be between 1 and 300000 milliseconds.');
  }
  return timeout;
}

export function safeExternalUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch (error) {
    throw new ProtocolError('openLink requires a valid absolute URL.', { cause: error });
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) {
    throw new ProtocolError('openLink permits only credential-free HTTP(S) URLs.');
  }
  return url.href;
}

export function validateToolName(name: unknown): string {
  if (typeof name !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/u.test(name)) {
    throw new ProtocolError('Tool name must match [A-Za-z0-9_.-] and be at most 128 characters.');
  }
  return name;
}

function contentCapability(type: string): keyof SupportedContentBlockModalities | null {
  switch (type) {
    case 'text': return 'text';
    case 'image': return 'image';
    case 'audio': return 'audio';
    case 'resource': return 'resource';
    case 'resource_link': return 'resourceLink';
    default: return null;
  }
}

function requireString(record: JsonObject, key: string, label: string, allowEmpty = false): string {
  const value: unknown = Object.getOwnPropertyDescriptor(record, key)?.value;
  if (typeof value !== 'string' || (!allowEmpty && value.length === 0)) {
    throw new ProtocolError(`${label}.${key} must be ${allowEmpty ? 'a string' : 'a non-empty string'}.`);
  }
  return value;
}

function requireMimeType(record: JsonObject, label: string): void {
  const mimeType = requireString(record, 'mimeType', label);
  if (!/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/iu.test(mimeType)) {
    throw new ProtocolError(`${label}.mimeType must be a valid media type.`);
  }
}

function requireBase64(record: JsonObject, key: string, label: string): void {
  const value = requireString(record, key, label);
  const end = value.endsWith('==') ? value.length - 2 : value.endsWith('=') ? value.length - 1 : value.length;
  if (value.length % 4 !== 0 || /[^A-Za-z0-9+/]/u.test(value.slice(0, end))) {
    throw new ProtocolError(`${label}.${key} must be valid base64.`);
  }
}

function requireUri(record: JsonObject, key: string, label: string): void {
  const value = requireString(record, key, label);
  try {
    void new URL(value);
  } catch (error) {
    throw new ProtocolError(`${label}.${key} must be an absolute URI.`, { cause: error });
  }
}

function validateResourceLinkSize(record: JsonObject, label: string): void {
  if (!Object.hasOwn(record, 'size')) return;
  const size = record['size'];
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0) {
    throw new ProtocolError(`${label}.size must be a non-negative integer when supplied.`);
  }
}

export function validateContentBlock(block: ContentBlock, label: string): void {
  switch (block.type) {
    case 'text':
      requireString(block, 'text', label, true);
      return;
    case 'image':
    case 'audio':
      requireBase64(block, 'data', label);
      requireMimeType(block, label);
      return;
    case 'resource_link': {
      requireString(block, 'name', label);
      requireUri(block, 'uri', label);
      if (Object.hasOwn(block, 'mimeType')) requireMimeType(block, label);
      validateResourceLinkSize(block, label);
      return;
    }
    case 'resource': {
      const resource = block['resource'];
      if (!isJsonObject(resource)) throw new ProtocolError(`${label}.resource must be an object.`);
      requireUri(resource, 'uri', `${label}.resource`);
      if (Object.hasOwn(resource, 'mimeType')) requireMimeType(resource, `${label}.resource`);
      const hasText = Object.hasOwn(resource, 'text');
      const hasBlob = Object.hasOwn(resource, 'blob');
      if (hasText === hasBlob) {
        throw new ProtocolError(`${label}.resource must contain exactly one of text or blob.`);
      }
      if (hasText) requireString(resource, 'text', `${label}.resource`, true);
      else requireBase64(resource, 'blob', `${label}.resource`);
      return;
    }
  }
}

export function normalizeContent(
  content: unknown,
  modalities: SupportedContentBlockModalities,
  capability: string,
  limits?: ProtocolLimits,
): ContentBlock[] {
  if (!Array.isArray(content) || content.length === 0) {
    throw new ProtocolError(`${capability} content must be a non-empty array.`);
  }
  const enabled = new Map(Object.entries(modalities));
  return content.map((block) => {
    const parsed = cloneJsonObject(block, limits);
    const type = parsed['type'];
    if (typeof type !== 'string') {
      throw new ProtocolError(`${capability} contains an unsupported content block type.`);
    }
    const modality = contentCapability(type);
    if (!modality) throw new ProtocolError(`${capability} contains an unsupported content block type.`);
    if (!enabled.get(modality)) throw new CapabilityUnavailableError(`${capability}.${modality}`);
    const contentBlock = { ...parsed, type };
    validateContentBlock(contentBlock, `${capability}.${type}`);
    return contentBlock;
  });
}
