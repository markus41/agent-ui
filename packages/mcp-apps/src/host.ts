/**
 * The HOST half of MCP Apps.
 *
 * Everything in `bridge.ts` is written from inside the iframe looking out. This
 * module is written from outside it looking in: it turns a `ui://` resource and
 * its `_meta.ui` declaration into the finished, protocol-neutral values a host
 * surface needs to frame that app safely — a CSP string, an iframe `allow`
 * string, a sandbox token string, and a bounded document — and it owns the
 * capability taxonomy the host decides over.
 *
 * ### Why the split with `packages/core/src/components/app-host`
 *
 * `tools/guards/protocol-isolation.ts` confines protocol vocabulary to the
 * adapter packages, and `<aui-app-host>` lives in `packages/core`, outside
 * them. So every sentence of wire vocabulary — `_meta.ui`, the mime type, the
 * `ui/…` method names — is spoken here and nowhere else, and the element is
 * handed finished strings and a small neutral report envelope. That is not
 * guard-appeasement: it is what keeps a spec revision from becoming a component
 * migration (P1), and it is the seam a later wave plugs a full host-side
 * `McpAppBridge` into without touching the element.
 *
 * ### What this module refuses to decide
 *
 * Trusted-publisher identity, signed-resource verification, network egress
 * policy and where the audit trail is persisted are host responsibilities. This
 * module ships the *shape* — a typed capability set, an audit record, a policy
 * partition — and never the decision. `partitionCapabilities` is total and
 * mechanical: it tells a host which requested capabilities its own grant list
 * already covers. It never grants one.
 */
import { cloneJsonObject, isJsonObject, type ProtocolLimits, DEFAULT_PROTOCOL_LIMITS } from './protocol.js';
import {
  buildIframeAllow,
  buildMcpAppCsp,
  validatePermissions,
  validateResourceCsp,
  validateUiUri,
  type McpAppCspOptions,
  type UiResourceContent,
  type UiResourceDescriptor,
} from './server.js';
import { MCP_APP_MIME_TYPE, ProtocolError, type JsonValue } from './types.js';

/**
 * Every capability a hosted app may ask a host for, as an id the host decides
 * over. Each one is DENIED unless a host names it, and there is deliberately no
 * "all" value: a wildcard is how a capability set stops being a decision.
 *
 * The ids avoid the vocabulary of consent on purpose. A capability names a
 * REACH ("commit edits once granted"), never a verdict ("approved") — the
 * verdict belongs to the host's own consent surface, which
 * `tools/guards/consent-boundary.test.ts` keeps out of any shadow root but
 * `ToolCallCard`'s. An id spelled `write-after-confirmation` would put the word
 * "confirm" into a catalog event's enum and make this element read, to that
 * guard, like a second consent gate.
 */
export const MCP_APP_CAPABILITIES = [
  'read-workspace-state',
  'read-selected-files',
  'propose-edits',
  'commit-edits-on-grant',
  'open-external-link',
  'start-download',
  'invoke-host-tool',
  'write-clipboard-on-grant',
  'post-notification-on-grant',
  'read-host-resource',
  'send-host-message',
] as const;

export type McpAppCapability = (typeof MCP_APP_CAPABILITIES)[number];

/**
 * One short, host-facing line per capability, for the persistent disclosure a
 * host surface owes the person looking at it. Written as what the app can
 * REACH, in the present tense, because "this app can …" is the sentence a
 * disclosure completes.
 */
export const MCP_APP_CAPABILITY_SUMMARIES: Readonly<Record<McpAppCapability, string>> = Object.freeze({
  'read-workspace-state': 'read the current workspace state',
  'read-selected-files': 'read files you pick for it',
  'propose-edits': 'propose edits for you to review',
  'commit-edits-on-grant': 'write those edits once you grant it',
  'open-external-link': 'ask to open a link outside this window',
  'start-download': 'ask to start a download',
  'invoke-host-tool': 'call host tools by name',
  'write-clipboard-on-grant': 'put text on the clipboard once you grant it',
  'post-notification-on-grant': 'raise a notification once you grant it',
  'read-host-resource': 'read resources the host makes available',
  'send-host-message': 'send a message to the host conversation',
});

/**
 * The grant list a host that has decided nothing is holding. Empty, and frozen,
 * so "default deny" is a value a caller can pass rather than a rule a caller
 * has to remember.
 */
export const DEFAULT_GRANTED_CAPABILITIES: readonly McpAppCapability[] = Object.freeze([]);

export function isMcpAppCapability(value: unknown): value is McpAppCapability {
  return typeof value === 'string' && (MCP_APP_CAPABILITIES as readonly string[]).includes(value);
}

/**
 * Reads a capability list off untrusted input. Unknown ids are DROPPED rather
 * than rejected: a host running an older build of this library must not be
 * unable to frame an app that mentions a capability it has never heard of, and
 * an unknown id is denied by construction anyway — it can never appear in a
 * grant list. Duplicates collapse; order is the declared order, not the input's.
 */
export function parseCapabilityList(value: unknown): readonly McpAppCapability[] {
  const raw: unknown[] = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[\s,]+/u)
      : [];
  const seen = new Set<McpAppCapability>();
  for (const entry of raw.slice(0, 64)) {
    if (isMcpAppCapability(entry)) seen.add(entry);
  }
  return MCP_APP_CAPABILITIES.filter((capability) => seen.has(capability));
}

/** The longest app-supplied capability label a host disclosure will render. */
export const MCP_APP_CAPABILITY_LABEL_LIMIT = 120;

/**
 * Reads an app-supplied wording map off untrusted input: `{ [capability]: label }`.
 *
 * A label only changes the WORDS a disclosure uses for a capability the app
 * declared; it never adds, removes or re-marks one, so an app cannot use it to
 * under-report its reach. Keys that are not known capabilities are dropped,
 * values that are not strings or are blank after trimming are dropped (the
 * disclosure then falls back to the localized or default summary), invisible
 * direction controls are stripped, and every kept value is trimmed and bounded. Only own keys named in
 * `MCP_APP_CAPABILITIES` are ever read, so prototype keys are never consulted.
 * A JSON string is accepted too, for the attribute form.
 */
export function parseCapabilityLabels(
  value: unknown,
): Readonly<Partial<Record<McpAppCapability, string>>> {
  let source: unknown = value;
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source);
    } catch {
      return Object.freeze({});
    }
  }
  if (source === null || typeof source !== 'object' || Array.isArray(source)) {
    return Object.freeze({});
  }
  const labels: Partial<Record<McpAppCapability, string>> = {};
  for (const capability of MCP_APP_CAPABILITIES) {
    if (!Object.hasOwn(source, capability)) continue;
    const raw = (source as Record<string, unknown>)[capability];
    if (typeof raw !== 'string') continue;
    const label = boundLabel(
      raw.replace(BIDI_AND_DIRECTION_MARKS, '').replace(/\s+/gu, ' ').trim(),
    );
    if (label !== '') labels[capability] = label;
  }
  return Object.freeze(labels);
}

/**
 * Invisible direction controls: LRM/RLM (U+200E-200F), the embedding and
 * override controls (U+202A-202E) and the isolates (U+2066-2069). App wording
 * sits beside the host's own in-use or blocked mark, so a label must not be
 * able to reorder or visually swallow that mark.
 */
const BIDI_AND_DIRECTION_MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;

function boundLabel(value: string): string {
  const chars = Array.from(value);
  if (chars.length <= MCP_APP_CAPABILITY_LABEL_LIMIT) return value;
  return `${chars.slice(0, MCP_APP_CAPABILITY_LABEL_LIMIT - 3).join('').trimEnd()}...`;
}

/**
 * Splits what an app asked for against what a host has already granted.
 *
 * Total, mechanical and decision-free — see this module's header. `blocked` is
 * the set a host must either grant explicitly or leave denied; it is never
 * silently narrowed.
 */
export function partitionCapabilities(
  requested: readonly McpAppCapability[],
  granted: readonly McpAppCapability[],
): { readonly granted: readonly McpAppCapability[]; readonly blocked: readonly McpAppCapability[] } {
  const allowed = new Set(granted);
  return {
    granted: requested.filter((capability) => allowed.has(capability)),
    blocked: requested.filter((capability) => !allowed.has(capability)),
  };
}

/**
 * How a host may render an app's resource.
 *
 * Wave 1 implements the first two. `remote-dom` and `safe-html` are named here
 * — not omitted — because they are the two the MCP Apps ecosystem is moving
 * toward, and a union that pretends they do not exist forces the next wave to
 * widen a type that consumers have already switched over. Naming them while
 * `SUPPORTED_RENDER_MODES` excludes them is the honest shape: a host asking for
 * one gets a refusal it can render, not a half implementation.
 */
export type McpAppRenderMode = 'sandboxed-iframe' | 'structured' | 'remote-dom' | 'safe-html';

/** The modes a host surface can actually deliver today. */
export const SUPPORTED_RENDER_MODES = ['sandboxed-iframe', 'structured'] as const;

export type SupportedMcpAppRenderMode = (typeof SUPPORTED_RENDER_MODES)[number];

export function isSupportedRenderMode(value: unknown): value is SupportedMcpAppRenderMode {
  return typeof value === 'string' && (SUPPORTED_RENDER_MODES as readonly string[]).includes(value);
}

/**
 * The sandbox token set, written out literally, and the one policy string in
 * this file that no builder produces.
 *
 * `buildMcpAppCsp` and `buildIframeAllow` own the CSP and the `allow` list;
 * there is no third builder for `sandbox`, so this constant is it, and it is
 * deliberately a constant rather than a computation. `allow-same-origin` is
 * ABSENT and must stay absent: combined with `allow-scripts` it lets the framed
 * document reach through `document.domain` and its own origin's storage back at
 * the host, which voids the isolation the whole element exists to provide. An
 * app that needs more than scripts is an app the host should be serving from a
 * dedicated origin through the sandbox proxy, not one this token set should
 * grow for.
 */
export const STRICT_SANDBOX_TOKENS: readonly string[] = Object.freeze(['allow-scripts']);

/** The `sandbox` attribute value for the strict policy. */
export function buildSandboxTokens(): string {
  return STRICT_SANDBOX_TOKENS.join(' ');
}

/**
 * Everything a host surface needs to frame one app, with no protocol left in
 * it. Every string here is finished: a consumer applies it, it does not
 * assemble it.
 */
export type McpAppHostPlan = {
  /** The resource's `ui://` identity — display, audit and fallback link. */
  readonly resourceUri: string;
  /** The app's display name, as the resource declared it. */
  readonly name: string;
  /** `buildMcpAppCsp` output. */
  readonly csp: string;
  /** `buildIframeAllow` output; empty when the app declared no permissions. */
  readonly allow: string;
  /** `buildSandboxTokens` output. */
  readonly sandbox: string;
  /** The HTML the host frames, with the CSP already inlined as a meta policy. */
  readonly document: string;
  /** Whether the resource asked the host to draw a border around it. */
  readonly prefersBorder: boolean;
};

export type CreateMcpAppHostPlanOptions = {
  readonly descriptor: UiResourceDescriptor;
  readonly content: UiResourceContent;
  /** Host-only CSP choices; see `McpAppCspOptions`. */
  readonly csp?: McpAppCspOptions;
};

/**
 * The document's own policy, applied where a host cannot set a response header.
 *
 * A host serving the app over HTTP sets the CSP as a header and the framed
 * document never sees it. A host that frames the resource TEXT — which is the
 * ordinary MCP Apps delivery, since the resource arrives over the protocol
 * rather than from a URL — has no response to put a header on, so the policy
 * goes in as a `<meta http-equiv>`. Same policy, same builder, and it is
 * inserted at the very top of `<head>`: a policy that lands after the script it
 * governs does not govern it.
 */
export function withHostCsp(html: string, csp: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${csp.replaceAll('"', '&quot;')}">`;
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (!head) {
    throw new ProtocolError('The resource document has no <head> to carry its policy.');
  }
  const at = head.index + head[0].length;
  return `${html.slice(0, at)}\n${meta}${html.slice(at)}`;
}

function decodeBlob(blob: string): string {
  // Node and the browser disagree about which of these exists; the resource
  // may legitimately arrive as base64 in either.
  if (typeof atob === 'function') return atob(blob);
  return Buffer.from(blob, 'base64').toString('binary');
}

/**
 * Turns a validated `ui://` resource into a finished host plan.
 *
 * The CSP and the `allow` string come from `buildMcpAppCsp` and
 * `buildIframeAllow`, run over the resource's own `_meta.ui` declaration after
 * `validateResourceCsp` / `validatePermissions` have refused anything the spec
 * would not permit. Nothing here hand-writes a policy fragment, which is the
 * point: a host that assembles its own CSP has quietly forked the one the
 * server declared and the guard suite checks.
 */
export function createMcpAppHostPlan(options: CreateMcpAppHostPlanOptions): McpAppHostPlan {
  const { descriptor, content } = options;
  const resourceUri = validateUiUri(descriptor.uri);
  if (descriptor.mimeType !== MCP_APP_MIME_TYPE || content.mimeType !== MCP_APP_MIME_TYPE) {
    throw new ProtocolError('A hosted app resource must declare the MCP Apps profile mime type.');
  }
  if (content.uri !== resourceUri) {
    throw new ProtocolError('The resource content does not belong to the descriptor it arrived with.');
  }

  const declared = descriptor._meta?.ui ?? content._meta?.ui;
  const csp = buildMcpAppCsp(validateResourceCsp(declared?.csp), options.csp);
  const allow = buildIframeAllow(validatePermissions(declared?.permissions));

  const hasText = typeof content.text === 'string';
  const hasBlob = typeof content.blob === 'string';
  if (hasText === hasBlob) {
    throw new ProtocolError('A hosted app resource carries exactly one of text or blob.');
  }
  const html = hasText ? (content.text as string) : decodeBlob(content.blob as string);

  return {
    resourceUri,
    name: descriptor.name,
    csp,
    allow,
    sandbox: buildSandboxTokens(),
    document: withHostCsp(html, csp),
    prefersBorder: declared?.prefersBorder === true,
  };
}

/**
 * The neutral envelope a framed app speaks to its host surface.
 *
 * Three reports, no more, because three is what a host surface can act on
 * without understanding the app: it started, it wants a capability, it broke.
 * Everything richer is the bridge's job, and the bridge is not in wave 1.
 *
 * This envelope is what makes the element protocol-free. `toHostReport` below
 * maps real MCP Apps traffic onto it; a test app posts it directly.
 */
export type McpAppHostReport =
  | { readonly kind: 'ready' }
  | {
      readonly kind: 'capability-request';
      readonly capability: McpAppCapability;
      readonly requestId: string;
      readonly reason: string;
    }
  | { readonly kind: 'error'; readonly reason: string };

/** The envelope discriminator. Present so a host surface can ignore, cheaply, every other message on the channel. */
export const MCP_APP_HOST_CHANNEL = 'aui-app-host' as const;

const MAX_REASON_LENGTH = 512;
const MAX_REQUEST_ID_LENGTH = 128;

function boundedString(value: unknown, limit: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '' || trimmed.length > limit) return null;
  return trimmed;
}

/**
 * Reads a report off an untrusted `MessageEvent.data`.
 *
 * Returns `null` for anything at all that is not a well-formed report,
 * including input that throws while it is being read — the same total-parse
 * guarantee `parseJsonRpcMessage` gives, and for the same reason: the sender is
 * a document the host does not control, and a parser that can throw hands it a
 * way to take the host surface down. `cloneJsonValue` does the prototype-key,
 * depth and size refusals; everything below it is field checking.
 */
export function parseHostReport(
  raw: unknown,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): McpAppHostReport | null {
  let record;
  try {
    if (!isJsonObject(raw as JsonValue)) return null;
    record = cloneJsonObject(raw as JsonValue, limits);
  } catch {
    return null;
  }
  if (record['channel'] !== MCP_APP_HOST_CHANNEL) return null;

  switch (record['kind']) {
    case 'ready':
      return { kind: 'ready' };
    case 'error': {
      const reason = boundedString(record['reason'], MAX_REASON_LENGTH);
      return reason === null ? null : { kind: 'error', reason };
    }
    case 'capability-request': {
      const capability = record['capability'];
      const requestId = boundedString(record['requestId'], MAX_REQUEST_ID_LENGTH);
      const reason = boundedString(record['reason'], MAX_REASON_LENGTH);
      if (!isMcpAppCapability(capability) || requestId === null || reason === null) return null;
      return { kind: 'capability-request', capability, requestId, reason };
    }
    default:
      return null;
  }
}

/**
 * The adapter seam: real MCP Apps traffic onto the neutral envelope.
 *
 * Wave 1 recognises the three messages a host surface can act on without a full
 * bridge — the view's `initialized` notification, and the two host-decidable
 * requests. Everything else returns `null`, which is a host surface saying "not
 * mine" rather than "malformed". When a host-side `McpAppBridge` lands, it
 * replaces the body of this function and nothing in `packages/core` moves.
 */
export function toHostReport(message: unknown): McpAppHostReport | null {
  let record;
  try {
    if (!isJsonObject(message as JsonValue)) return null;
    record = cloneJsonObject(message as JsonValue);
  } catch {
    return null;
  }
  const method = record['method'];
  const params = isJsonObject(record['params']) ? record['params'] : undefined;
  const id = record['id'];

  if (method === 'ui/notifications/initialized') return { kind: 'ready' };
  if (method === 'ui/open-link') {
    const requestId = boundedString(typeof id === 'number' ? String(id) : id, MAX_REQUEST_ID_LENGTH);
    const reason = boundedString(params?.['url'], MAX_REASON_LENGTH) ?? 'an external link';
    return requestId === null
      ? null
      : { kind: 'capability-request', capability: 'open-external-link', requestId, reason };
  }
  if (method === 'ui/message') {
    const requestId = boundedString(typeof id === 'number' ? String(id) : id, MAX_REQUEST_ID_LENGTH);
    return requestId === null
      ? null
      : {
          kind: 'capability-request',
          capability: 'invoke-host-tool',
          requestId,
          reason: 'send a message on your behalf',
        };
  }
  return null;
}

export type McpAppAuditOutcome = 'granted' | 'blocked' | 'used';

/**
 * One line of the audit stream a host surface emits for every capability it
 * grants, denies or sees used.
 *
 * Flat scalars only, and that is a packaging constraint rather than a
 * preference: this record crosses the generated .NET boundary as an
 * `EventArgs`, and `scripts/build-nuget.mjs` maps anything that is not a
 * string, number or boolean to an opaque `JsonElement` a Blazor consumer then
 * has to parse by hand. Where the audit trail is persisted, and for how long,
 * is the host's decision and is not modelled here.
 */
export type McpAppAuditRecord = {
  readonly resourceUri: string;
  readonly capability: McpAppCapability;
  readonly outcome: McpAppAuditOutcome;
  readonly requestId: string;
  readonly atMs: number;
};

export function createAuditRecord(record: McpAppAuditRecord): McpAppAuditRecord {
  return Object.freeze({ ...record });
}
