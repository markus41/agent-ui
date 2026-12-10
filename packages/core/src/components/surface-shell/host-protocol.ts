/**
 * The P2 boundary. Wire shapes are parsed into our own types here and nowhere
 * else, so no protocol SDK type ever reaches a component.
 *
 * parseHostMessage returns null rather than throwing on any input, including
 * a shape it does not recognise and an input that throws while being read
 * (a throwing getter, a Proxy trap). This parser sees EVERY message the host
 * posts, including ones addressed to other extensions; throwing would turn an
 * unrelated message into a crash. Prior art: AguiEvent.cs in the WagonWorks
 * installer, which mirrors AG-UI's event families with zero dependency on any
 * AG-UI SDK.
 *
 * Wire contract: MCP Apps spec 2026-01-26 (SEP-1865, `@modelcontextprotocol/ext-apps`
 * 1.7.5), spec shapes only: `ui/notifications/host-context-changed` carries
 * the PARTIAL context directly as `params`, `tool-result` params IS the
 * CallToolResult, and tool input travels as `params.arguments`. The
 * pre-conformance aui shapes (`params.hostContext`, `params.result`,
 * `params.input`) are no longer read: no fixture in this repo or in the
 * installer contract (fixtures/mcp-apps) sends them, and the handshake path
 * (@ahling_dev/agent-ui-mcp-apps' McpAppBridge) never did.
 *
 * Two parsers live here because the bridge has two inbound paths. After the
 * `ui/initialize` handshake, McpAppBridge parses and validates every
 * notification itself and hands already-structured payloads to the
 * `*FromBridge` mappers below. Before the handshake completes — or for a
 * pre-conformance host that never answers it — `parseHostMessage` reads the
 * raw postMessage payload directly. Both produce the same `HostMessage`
 * union, so nothing above this file can tell which path delivered a message.
 */

import { canonicalLocale, canonicalTimeZone } from '../../localization.js';

/** Protocol revision this library speaks, sent in the `ui/initialize` handshake. */
export const PROTOCOL_VERSION = '2026-01-26';

export type DisplayMode = 'inline' | 'fullscreen' | 'pip';
export type HostTheme = 'light' | 'dark';
export type HostPlatform = 'web' | 'desktop' | 'mobile';

export type SafeAreaInsets = {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
};

/**
 * Per axis the spec offers fixed (`height`/`width`: fill the container),
 * flexible (`maxHeight`/`maxWidth`: content-sized up to a bound) or unbounded
 * (field omitted). Fixed wins when a host sends both for one axis.
 */
export type ContainerDimensions = {
  readonly height?: number;
  readonly maxHeight?: number;
  readonly width?: number;
  readonly maxWidth?: number;
};

export type HostContext = {
  readonly theme: HostTheme;
  readonly variables: Readonly<Record<string, string>>;
  /** Host-provided `@font-face`/`@import` CSS (`styles.css.fonts`), for document-level injection. */
  readonly fontCss?: string;
  readonly displayMode?: DisplayMode;
  readonly availableDisplayModes?: readonly DisplayMode[];
  /** The fixed height, or the flexible bound, of the host container — whichever it sent. */
  readonly maxHeight?: number;
  readonly containerDimensions?: ContainerDimensions;
  readonly safeAreaInsets?: SafeAreaInsets;
  readonly locale?: string;
  readonly timeZone?: string;
  readonly platform?: HostPlatform;
  /** `deviceCapabilities.touch`, when the host reported it. */
  readonly touch?: boolean;
  /** `deviceCapabilities.hover`, when the host reported it. */
  readonly hover?: boolean;
  /** `toolInfo.tool.name` — the tool call that instantiated this view. */
  readonly toolName?: string;
};

/**
 * A partial context update: a key is present only when the host reported that
 * field. Absence means "unchanged", never "reset to default" — defaults are
 * applied exactly once, in mergeHostContext's seed.
 */
export type HostContextPatch = {
  readonly theme?: HostTheme;
  readonly variables?: Readonly<Record<string, string>>;
  readonly fontCss?: string;
  readonly displayMode?: DisplayMode;
  readonly availableDisplayModes?: readonly DisplayMode[];
  readonly maxHeight?: number;
  readonly containerDimensions?: ContainerDimensions;
  readonly safeAreaInsets?: SafeAreaInsets;
  readonly locale?: string;
  readonly timeZone?: string;
  readonly platform?: HostPlatform;
  readonly touch?: boolean;
  readonly hover?: boolean;
  readonly toolName?: string;
};

export type HostMessage =
  | { readonly kind: 'host-context'; readonly patch: HostContextPatch }
  | { readonly kind: 'tool-result'; readonly payload: unknown }
  | { readonly kind: 'tool-input'; readonly payload: unknown; readonly partial: boolean }
  /** `reason` is present only when the host explained the cancellation. */
  | { readonly kind: 'tool-cancelled'; readonly reason?: string }
  | { readonly kind: 'teardown'; readonly id: string | number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Only a custom-property name may pass. The widget applies each entry with
 * `style.setProperty(name, value)`, and that call accepts ordinary property
 * names too — a host sending `{ display: "none" }` would otherwise hide the
 * surface, and `{ position: "fixed" }` would let it cover the frame.
 */
const CUSTOM_PROPERTY_NAME = /^--[a-z0-9-]{1,128}$/u;
const MAX_FONT_CSS_LENGTH = 100_000;
/**
 * A cancellation reason is rendered verbatim as the surface's detail line, so
 * it is bounded here rather than at the render site. Over-long input is
 * dropped rather than truncated — same rule as `styles.css.fonts` above —
 * because a reason cut mid-sentence reads as a rendering bug to the person,
 * while no reason at all falls back to honest built-in copy.
 */
const MAX_CANCEL_REASON_LENGTH = 512;
// Same rule @ahling_dev/agent-ui-mcp-apps' bridge enforces on a tool name it
// registers — kept in sync by inspection, not by importing across the P2
// boundary (this file owns wire parsing for the core package alone).
const TOOL_NAME = /^[A-Za-z0-9_.-]{1,128}$/u;

function readCancelReason(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 || trimmed.length > MAX_CANCEL_REASON_LENGTH ? undefined : trimmed;
}

/**
 * A CallToolResult that carries nothing renderable — no content block and no
 * structuredContent — is reported with an undefined payload so the surface
 * shows its empty state rather than a blank ready slot.
 */
function isEmptyToolResult(result: {
  readonly content: readonly unknown[];
  readonly structuredContent?: unknown;
  readonly isError?: unknown;
}): boolean {
  // A failure with nothing else in it is still a failure to show, never an
  // empty state.
  return result.content.length === 0 && result.structuredContent === undefined && result.isError !== true;
}

function readVariables(styles: unknown): Record<string, string> {
  if (!isRecord(styles) || !isRecord(styles['variables'])) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(styles['variables'])) {
    if (typeof value === 'string' && CUSTOM_PROPERTY_NAME.test(key)) out[key] = value;
  }
  return out;
}

function readFontCss(styles: unknown): string | undefined {
  if (!isRecord(styles) || !isRecord(styles['css'])) return undefined;
  const fonts = styles['css']['fonts'];
  return typeof fonts === 'string' && fonts.length <= MAX_FONT_CSS_LENGTH ? fonts : undefined;
}

function readDisplayMode(value: unknown): DisplayMode | undefined {
  return value === 'inline' || value === 'fullscreen' || value === 'pip' ? value : undefined;
}

function readDimension(dimensions: Record<string, unknown>, key: string): number | undefined {
  const value = dimensions[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function readContainerDimensions(dimensions: unknown): ContainerDimensions | undefined {
  if (!isRecord(dimensions)) return undefined;
  const out: { height?: number; maxHeight?: number; width?: number; maxWidth?: number } = {};
  const height = readDimension(dimensions, 'height');
  const maxHeight = readDimension(dimensions, 'maxHeight');
  const width = readDimension(dimensions, 'width');
  const maxWidth = readDimension(dimensions, 'maxWidth');
  if (height !== undefined) out.height = height;
  else if (maxHeight !== undefined) out.maxHeight = maxHeight;
  if (width !== undefined) out.width = width;
  else if (maxWidth !== undefined) out.maxWidth = maxWidth;
  return Object.keys(out).length > 0 ? out : undefined;
}

function readSafeAreaInsets(value: unknown): SafeAreaInsets | undefined {
  if (!isRecord(value)) return undefined;
  const top = value['top'];
  const right = value['right'];
  const bottom = value['bottom'];
  const left = value['left'];
  if (
    typeof top !== 'number' ||
    typeof right !== 'number' ||
    typeof bottom !== 'number' ||
    typeof left !== 'number'
  ) {
    return undefined;
  }
  return { top, right, bottom, left };
}

function readDeviceCapabilities(value: unknown): { touch?: boolean; hover?: boolean } {
  if (!isRecord(value)) return {};
  const out: { touch?: boolean; hover?: boolean } = {};
  if (typeof value['touch'] === 'boolean') out.touch = value['touch'];
  if (typeof value['hover'] === 'boolean') out.hover = value['hover'];
  return out;
}

function readToolName(toolInfo: unknown): string | undefined {
  if (!isRecord(toolInfo) || !isRecord(toolInfo['tool'])) return undefined;
  const name = toolInfo['tool']['name'];
  return typeof name === 'string' && TOOL_NAME.test(name) ? name : undefined;
}

/**
 * Parse a raw host-context object (from an initialize result or a
 * host-context-changed notification) into a patch containing only the fields
 * the host actually sent. Returns null when nothing recognisable is present,
 * so an empty update is a no-op rather than a reset.
 */
export function parseHostContextPatch(raw: unknown): HostContextPatch | null {
  if (!isRecord(raw)) return null;
  const patch: {
    theme?: HostTheme;
    variables?: Record<string, string>;
    fontCss?: string;
    displayMode?: DisplayMode;
    availableDisplayModes?: DisplayMode[];
    maxHeight?: number;
    containerDimensions?: ContainerDimensions;
    safeAreaInsets?: SafeAreaInsets;
    locale?: string;
    timeZone?: string;
    platform?: HostPlatform;
    touch?: boolean;
    hover?: boolean;
    toolName?: string;
  } = {};

  const theme = raw['theme'];
  if (theme === 'dark' || theme === 'light') patch.theme = theme;
  if (isRecord(raw['styles'])) {
    patch.variables = readVariables(raw['styles']);
    const fontCss = readFontCss(raw['styles']);
    if (fontCss !== undefined) patch.fontCss = fontCss;
  }
  const displayMode = readDisplayMode(raw['displayMode']);
  if (displayMode) patch.displayMode = displayMode;
  const available = raw['availableDisplayModes'];
  if (Array.isArray(available)) {
    const modes = available
      .map(readDisplayMode)
      .filter((mode): mode is DisplayMode => mode !== undefined);
    if (modes.length > 0) patch.availableDisplayModes = modes;
  }
  const containerDimensions = readContainerDimensions(raw['containerDimensions']);
  if (containerDimensions) {
    patch.containerDimensions = containerDimensions;
    // Either the fixed height or the flexible bound answers "how tall may I render".
    const maxHeight = containerDimensions.height ?? containerDimensions.maxHeight;
    if (maxHeight !== undefined) patch.maxHeight = maxHeight;
  }
  const safeAreaInsets = readSafeAreaInsets(raw['safeAreaInsets']);
  if (safeAreaInsets) patch.safeAreaInsets = safeAreaInsets;
  const locale = canonicalLocale(raw['locale']);
  if (locale) patch.locale = locale;
  const timeZone = canonicalTimeZone(raw['timeZone']);
  if (timeZone) patch.timeZone = timeZone;
  const platform = raw['platform'];
  if (platform === 'web' || platform === 'desktop' || platform === 'mobile') {
    patch.platform = platform;
  }
  const deviceCapabilities = readDeviceCapabilities(raw['deviceCapabilities']);
  if (deviceCapabilities.touch !== undefined) patch.touch = deviceCapabilities.touch;
  if (deviceCapabilities.hover !== undefined) patch.hover = deviceCapabilities.hover;
  const toolName = readToolName(raw['toolInfo']);
  if (toolName !== undefined) patch.toolName = toolName;

  return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * Fold a patch into the current context. The seed (theme light, no variables)
 * is applied only when there is no base yet; patch keys are present only when
 * the host sent them, so a plain spread never clobbers a field with undefined.
 */
export function mergeHostContext(
  base: HostContext | undefined,
  patch: HostContextPatch,
): HostContext {
  return { theme: 'light', variables: {}, ...base, ...patch };
}

export type InitializeOutcome = {
  /** Parsed initial context, or null when the result carried none we recognise. */
  readonly hostContext: HostContextPatch | null;
};

/**
 * Recognise the host's response to a `ui/initialize` request. Returns null
 * for anything that is not that response (wrong id, no `result`, hostile
 * input) — same null-not-throw guarantee as parseHostMessage. The embedded
 * bridge no longer correlates the handshake itself (McpAppBridge does, with
 * request ids, timeouts and error rejection); this stays exported for a
 * consumer that drives the wire by hand and wants the same context parsing.
 */
export function parseInitializeResult(
  raw: unknown,
  expectedId: number,
): InitializeOutcome | null {
  try {
    if (!isRecord(raw)) return null;
    if (raw['id'] !== expectedId) return null;
    if (!('result' in raw)) return null;
    const result = raw['result'];
    const hostContext = isRecord(result) ? parseHostContextPatch(result['hostContext']) : null;
    return { hostContext };
  } catch {
    return null;
  }
}

export function parseHostMessage(raw: unknown): HostMessage | null {
  // A malicious or merely unusual `raw` (a throwing getter, a Proxy trap) must
  // not turn into an uncaught exception here — see the file-level note. This
  // is unreachable through the real transport, since postMessage delivers a
  // structured clone and getters/Proxies do not survive that clone, but
  // parseHostMessage is also exported and callable directly, so the guarantee
  // is made unconditional rather than resting on how callers are expected to
  // behave.
  try {
    return parseHostMessageUnchecked(raw);
  } catch {
    return null;
  }
}

function parseHostMessageUnchecked(raw: unknown): HostMessage | null {
  if (!isRecord(raw)) return null;
  const method = raw['method'];
  if (typeof method !== 'string') return null;
  const params = isRecord(raw['params']) ? raw['params'] : {};

  switch (method) {
    case 'ui/notifications/host-context-changed': {
      // Spec shape: `params` IS the partial context.
      const patch = parseHostContextPatch(params);
      if (!patch) return null;
      return { kind: 'host-context', patch };
    }
    case 'ui/notifications/tool-result': {
      // Spec: params IS the CallToolResult. MCP's own schema defaults `content`
      // to [] rather than requiring it, and a UI-oriented server may send only
      // structuredContent — so a missing array reads as empty, and only a
      // present-but-wrong `content` marks the params as not a tool result.
      // A bare notification is "no result", so the empty state survives it.
      const rawContent = params['content'];
      if (rawContent !== undefined && !Array.isArray(rawContent)) return null;
      const content = rawContent ?? [];
      const result = { content, structuredContent: params['structuredContent'], isError: params['isError'] };
      return { kind: 'tool-result', payload: isEmptyToolResult(result) ? undefined : { ...params, content } };
    }
    case 'ui/notifications/tool-input':
      return { kind: 'tool-input', payload: params['arguments'], partial: false };
    case 'ui/notifications/tool-input-partial':
      return { kind: 'tool-input', payload: params['arguments'], partial: true };
    case 'ui/notifications/tool-cancelled': {
      const reason = readCancelReason(params['reason']);
      return reason === undefined ? { kind: 'tool-cancelled' } : { kind: 'tool-cancelled', reason };
    }
    case 'ui/resource-teardown': {
      const id = raw['id'];
      // The host awaits our reply, so a teardown without an id is unanswerable.
      if (typeof id !== 'string' && typeof id !== 'number') return null;
      return { kind: 'teardown', id };
    }
    default:
      return null;
  }
}

/*
 * Mappers for the handshake path. McpAppBridge (@ahling_dev/agent-ui-mcp-apps)
 * has already validated these payloads against the wire contract; what is
 * left is projecting its `HostContext` and `AppEventMap` shapes onto ours.
 * Parameters are typed structurally — the McpAppBridge types assign to them —
 * so this file's declaration stays free of any protocol SDK type (P2) and the
 * bridge remains the only file that imports the package.
 */

/**
 * McpAppBridge merges every host-context patch itself and emits the resulting
 * FULL context (wire shape, `styles.variables` already filtered to custom
 * property names, `toolInfo`, `deviceCapabilities`, `safeAreaInsets` and so
 * on). Canonicalising locale and time zone, deriving `maxHeight` and
 * flattening the nested fields is the same work `parseHostContextPatch` does
 * for a raw notification, so it is reused here rather than duplicated.
 *
 * The returned patch is therefore complete: merged over an empty base it IS
 * the current context, and a consumer that reads `HostBridge.getHostContext()`
 * sees exactly that. A field McpAppBridge stopped carrying (a host revoked its
 * style variables wholesale) is absent from the patch and so from the context.
 */
export function hostContextPatchFromBridge(context: object): HostContextPatch {
  return parseHostContextPatch(context) ?? {};
}

export function toolInputFromBridge(
  input: { readonly arguments?: unknown },
  partial: boolean,
): HostMessage {
  return { kind: 'tool-input', payload: input.arguments, partial };
}

export function toolResultFromBridge(result: {
  readonly content: readonly unknown[];
  readonly structuredContent?: unknown;
  readonly isError?: boolean;
}): HostMessage {
  return { kind: 'tool-result', payload: isEmptyToolResult(result) ? undefined : result };
}

/**
 * The text a failed tool result carries, bounded like a cancellation reason,
 * so the shell can show it as the error state's detail line. Reads only the
 * first text block; anything else stays with the slotted content.
 */
export function isToolResultError(payload: unknown): boolean {
  return isRecord(payload) && payload['isError'] === true;
}

export function readToolResultError(payload: unknown): string | undefined {
  if (!isToolResultError(payload) || !isRecord(payload)) return undefined;
  const content = payload['content'];
  const first = Array.isArray(content)
    ? content.find((block) => isRecord(block) && block['type'] === 'text')
    : undefined;
  return isRecord(first) ? readCancelReason(first['text']) : undefined;
}

export function toolCancelledFromBridge(event: { readonly reason?: string }): HostMessage {
  const reason = readCancelReason(event.reason);
  return reason === undefined ? { kind: 'tool-cancelled' } : { kind: 'tool-cancelled', reason };
}
