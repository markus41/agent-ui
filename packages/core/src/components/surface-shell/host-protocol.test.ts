import { describe, it, expect } from 'vitest';
import {
  hostContextPatchFromBridge,
  isToolResultError,
  mergeHostContext,
  parseHostContextPatch,
  parseHostMessage,
  parseInitializeResult,
  readToolResultError,
  toolCancelledFromBridge,
  toolInputFromBridge,
  toolResultFromBridge,
} from './host-protocol.js';

const rpc = (method: string, params?: unknown, id?: string | number) => ({
  jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }), ...(id === undefined ? {} : { id }),
});

describe('parseHostMessage', () => {
  it('maps a spec-shaped host-context notification (params IS the partial context)', () => {
    const msg = parseHostMessage(
      rpc('ui/notifications/host-context-changed', {
        theme: 'dark',
        styles: { variables: { '--color-text-primary': 'white' } },
      }),
    );
    expect(msg).toEqual({
      kind: 'host-context',
      patch: { theme: 'dark', variables: { '--color-text-primary': 'white' } },
    });
  });

  it('no longer reads the pre-conformance nested params.hostContext shape', () => {
    // Nothing in fixtures/mcp-apps sends it, and the handshake path
    // (McpAppBridge) never accepted it; one shape on both paths.
    expect(
      parseHostMessage(
        rpc('ui/notifications/host-context-changed', {
          hostContext: { theme: 'dark', styles: { variables: { '--color-text-primary': 'white' } } },
        }),
      ),
    ).toBeNull();
  });

  it('omits theme from the patch when the host did not send it, so a partial update cannot reset it', () => {
    const msg = parseHostMessage(
      rpc('ui/notifications/host-context-changed', { displayMode: 'fullscreen' }),
    );
    expect(msg).toEqual({ kind: 'host-context', patch: { displayMode: 'fullscreen' } });
  });

  it('carries the widened context surface, including canonical locale and time zone', () => {
    const msg = parseHostMessage(
      rpc('ui/notifications/host-context-changed', {
        theme: 'light',
        displayMode: 'pip',
        availableDisplayModes: ['inline', 'pip', 'bogus'],
        containerDimensions: { maxHeight: 480, maxWidth: 640 },
        safeAreaInsets: { top: 20, right: 0, bottom: 34, left: 0 },
        locale: 'de-DE',
        timeZone: 'europe/berlin',
        platform: 'desktop',
      }),
    );
    expect(msg).toEqual({
      kind: 'host-context',
      patch: {
        theme: 'light',
        displayMode: 'pip',
        availableDisplayModes: ['inline', 'pip'],
        maxHeight: 480,
        containerDimensions: { maxHeight: 480, maxWidth: 640 },
        safeAreaInsets: { top: 20, right: 0, bottom: 34, left: 0 },
        locale: 'de-DE',
        timeZone: 'Europe/Berlin',
        platform: 'desktop',
      },
    });
  });

  it('reads a fixed container height as maxHeight, since either bounds the render', () => {
    const msg = parseHostMessage(
      rpc('ui/notifications/host-context-changed', { containerDimensions: { height: 320 } }),
    );
    expect(msg).toEqual({
      kind: 'host-context',
      patch: { maxHeight: 320, containerDimensions: { height: 320 } },
    });
  });

  it('keeps each container axis independent and lets a fixed axis win over its bound', () => {
    const msg = parseHostMessage(
      rpc('ui/notifications/host-context-changed', {
        containerDimensions: { height: 320, maxHeight: 900, maxWidth: 640 },
      }),
    );
    expect(msg).toEqual({
      kind: 'host-context',
      patch: { maxHeight: 320, containerDimensions: { height: 320, maxWidth: 640 } },
    });
  });

  it('drops non-finite or negative container dimensions instead of forwarding them to CSS', () => {
    expect(
      parseHostMessage(
        rpc('ui/notifications/host-context-changed', {
          containerDimensions: { height: Number.POSITIVE_INFINITY, maxWidth: -1, width: Number.NaN },
        }),
      ),
    ).toBeNull();
  });

  it('accepts only custom-property names as style variables', () => {
    // setProperty() also takes ordinary property names, so a host could
    // otherwise hide or reposition the surface through `styles.variables`.
    const msg = parseHostMessage(
      rpc('ui/notifications/host-context-changed', {
        styles: {
          variables: {
            '--color-text-primary': 'white',
            '--aui-surface': 'rebeccapurple',
            display: 'none',
            position: 'fixed',
            '--Uppercase': 'x',
            '--': 'empty',
            '--ok-but-not-a-string': 3,
          },
        },
      }),
    );
    expect(msg).toEqual({
      kind: 'host-context',
      patch: { variables: { '--color-text-primary': 'white', '--aui-surface': 'rebeccapurple' } },
    });
  });

  it('carries bounded host font CSS from styles.css.fonts', () => {
    const fonts = '@font-face { font-family: "Host"; src: url("https://fonts.example/h.woff2"); }';
    expect(
      parseHostMessage(rpc('ui/notifications/host-context-changed', { styles: { css: { fonts } } })),
    ).toEqual({ kind: 'host-context', patch: { variables: {}, fontCss: fonts } });
    expect(
      parseHostMessage(
        rpc('ui/notifications/host-context-changed', {
          styles: { css: { fonts: 'x'.repeat(100_001) } },
        }),
      ),
    ).toEqual({ kind: 'host-context', patch: { variables: {} } });
  });

  it('reads deviceCapabilities.touch/hover as booleans, only when present', () => {
    expect(
      parseHostMessage(
        rpc('ui/notifications/host-context-changed', { deviceCapabilities: { touch: true, hover: false } }),
      ),
    ).toEqual({ kind: 'host-context', patch: { touch: true, hover: false } });
    expect(
      parseHostMessage(
        rpc('ui/notifications/host-context-changed', { deviceCapabilities: { touch: true } }),
      ),
    ).toEqual({ kind: 'host-context', patch: { touch: true } });
  });

  it('drops non-boolean deviceCapabilities fields instead of coercing them', () => {
    expect(
      parseHostMessage(
        rpc('ui/notifications/host-context-changed', { deviceCapabilities: { touch: 'yes', hover: 1 } }),
      ),
    ).toBeNull();
  });

  it('reads toolInfo.tool.name into toolName', () => {
    expect(
      parseHostMessage(
        rpc('ui/notifications/host-context-changed', { toolInfo: { id: 1, tool: { name: 'get_weather' } } }),
      ),
    ).toEqual({ kind: 'host-context', patch: { toolName: 'get_weather' } });
  });

  it('drops a toolInfo.tool.name that does not match the bounded tool-name shape', () => {
    expect(
      parseHostMessage(
        rpc('ui/notifications/host-context-changed', { toolInfo: { tool: { name: 'bad name!' } } }),
      ),
    ).toBeNull();
    expect(
      parseHostMessage(
        rpc('ui/notifications/host-context-changed', { toolInfo: { tool: { name: 'x'.repeat(129) } } }),
      ),
    ).toBeNull();
  });

  it('drops an incomplete safeAreaInsets rather than inventing zeros', () => {
    const msg = parseHostMessage(
      rpc('ui/notifications/host-context-changed', {
        theme: 'dark',
        safeAreaInsets: { top: 20, right: 0 },
      }),
    );
    expect(msg).toEqual({ kind: 'host-context', patch: { theme: 'dark' } });
  });

  it('maps a spec-shaped tool result: params IS the CallToolResult', () => {
    expect(
      parseHostMessage(rpc('ui/notifications/tool-result', { content: [{ type: 'text', text: 'ok' }] })),
    ).toEqual({ kind: 'tool-result', payload: { content: [{ type: 'text', text: 'ok' }] } });
  });

  it('drops a tool result whose content is present but not an array', () => {
    expect(parseHostMessage(rpc('ui/notifications/tool-result', { content: 'ok' }))).toBeNull();
  });

  it('reads a missing content array as empty, so a structuredContent-only result still lands', () => {
    // MCP's CallToolResult schema defaults `content` to []; a UI-bound server
    // may send only the half meant for rendering.
    expect(parseHostMessage(rpc('ui/notifications/tool-result', { structuredContent: { rows: 3 } })))
      .toEqual({ kind: 'tool-result', payload: { structuredContent: { rows: 3 }, content: [] } });
    // The pre-conformance params.result shape carries neither half: empty state.
    expect(parseHostMessage(rpc('ui/notifications/tool-result', { result: { rows: 3 } })))
      .toEqual({ kind: 'tool-result', payload: undefined });
  });

  it('exposes a failed result and its bounded text detail', () => {
    const failed = { content: [{ type: 'image', data: '', mimeType: 'image/png' }, { type: 'text', text: '  API key invalid  ' }], isError: true };
    expect(isToolResultError(failed)).toBe(true);
    expect(readToolResultError(failed)).toBe('API key invalid');
    expect(isToolResultError({ content: [{ type: 'text', text: 'fine' }] })).toBe(false);
    expect(readToolResultError({ content: [], isError: true })).toBeUndefined();
    // A failure with nothing else in it is still a defined payload, never the empty state.
    expect(parseHostMessage(rpc('ui/notifications/tool-result', { isError: true })))
      .toEqual({ kind: 'tool-result', payload: { isError: true, content: [] } });
    expect(toolResultFromBridge({ content: [], isError: true }))
      .toEqual({ kind: 'tool-result', payload: { content: [], isError: true } });
    expect(readToolResultError({ content: [{ type: 'text', text: 'x'.repeat(513) }], isError: true })).toBeUndefined();
  });

  it('keeps an empty tool-result notification as undefined payload, so the empty state survives', () => {
    expect(parseHostMessage(rpc('ui/notifications/tool-result')))
      .toEqual({ kind: 'tool-result', payload: undefined });
    expect(parseHostMessage(rpc('ui/notifications/tool-result', { content: [] })))
      .toEqual({ kind: 'tool-result', payload: undefined });
  });

  it('treats structuredContent alone as a real result', () => {
    expect(parseHostMessage(rpc('ui/notifications/tool-result', { content: [], structuredContent: { rows: 3 } })))
      .toEqual({ kind: 'tool-result', payload: { content: [], structuredContent: { rows: 3 } } });
  });

  it('distinguishes partial tool input from complete, in the spec shape (params.arguments)', () => {
    expect(parseHostMessage(rpc('ui/notifications/tool-input', { arguments: { q: 'a' } })))
      .toEqual({ kind: 'tool-input', payload: { q: 'a' }, partial: false });
    expect(parseHostMessage(rpc('ui/notifications/tool-input-partial', { arguments: { q: 'a' } })))
      .toEqual({ kind: 'tool-input', payload: { q: 'a' }, partial: true });
  });

  it('no longer reads the pre-conformance tool-input shape (params.input)', () => {
    expect(parseHostMessage(rpc('ui/notifications/tool-input', { input: { q: 'a' } })))
      .toEqual({ kind: 'tool-input', payload: undefined, partial: false });
    expect(parseHostMessage(rpc('ui/notifications/tool-input-partial', { input: { q: 'a' } })))
      .toEqual({ kind: 'tool-input', payload: undefined, partial: true });
  });

  it('maps cancellation', () => {
    expect(parseHostMessage(rpc('ui/notifications/tool-cancelled'))).toEqual({ kind: 'tool-cancelled' });
  });

  it('carries a trimmed cancellation reason when the host explained itself', () => {
    expect(parseHostMessage(rpc('ui/notifications/tool-cancelled', { reason: '  The person stopped it.  ' })))
      .toEqual({ kind: 'tool-cancelled', reason: 'The person stopped it.' });
  });

  it.each([
    ['a non-string reason', { reason: { text: 'stopped' } }],
    ['an empty reason', { reason: '' }],
    ['a whitespace-only reason', { reason: '   ' }],
    // Rendered verbatim as the surface detail line, so an unbounded reason is
    // dropped rather than truncated — the designed copy is the honest fallback.
    ['a reason past the 512-character bound', { reason: 'x'.repeat(513) }],
  ])('drops %s and still reports the cancellation', (_label, params) => {
    expect(parseHostMessage(rpc('ui/notifications/tool-cancelled', params)))
      .toEqual({ kind: 'tool-cancelled' });
  });

  it('keeps a reason exactly at the bound', () => {
    const reason = 'x'.repeat(512);
    expect(parseHostMessage(rpc('ui/notifications/tool-cancelled', { reason })))
      .toEqual({ kind: 'tool-cancelled', reason });
  });

  it('carries the request id on teardown, because the host awaits our reply', () => {
    expect(parseHostMessage(rpc('ui/resource-teardown', {}, 7))).toEqual({ kind: 'teardown', id: 7 });
  });

  // Strict-parse-or-null: this runs on EVERY message the host sends, including
  // ones aimed at other extensions. Returning null rather than throwing is what
  // lets an unrelated message pass through harmlessly.
  it.each([
    ['unknown method', rpc('ui/notifications/something-else')],
    ['not an object', 'hello'],
    ['null', null],
    ['missing method', { jsonrpc: '2.0' }],
    ['teardown without id', rpc('ui/resource-teardown', {})],
    ['host-context with nothing recognisable', rpc('ui/notifications/host-context-changed', {})],
    ['host-context with only the pre-conformance nested hostContext', rpc('ui/notifications/host-context-changed', { hostContext: { theme: 'dark' } })],
  ])('returns null for %s rather than throwing', (_label, raw) => {
    expect(parseHostMessage(raw)).toBeNull();
  });

  // parseHostMessage is exported and callable directly (not just via the
  // postMessage bridge, whose structured clone would strip these away), so
  // the null-not-throw guarantee has to hold even against a hostile `raw`
  // that throws while being read.
  it.each([
    [
      'a getter that throws on `method`',
      Object.defineProperty({}, 'method', {
        enumerable: true,
        get(): string {
          throw new Error('boom');
        },
      }),
    ],
    [
      'a proxy that throws on any property get',
      new Proxy(
        {},
        {
          get(): never {
            throw new Error('boom');
          },
        },
      ),
    ],
    [
      '`params` as a getter that throws',
      {
        method: 'ui/notifications/tool-result',
        get params(): unknown {
          throw new Error('boom');
        },
      },
    ],
  ])('returns null for %s rather than throwing', (_label, raw) => {
    expect(() => parseHostMessage(raw)).not.toThrow();
    expect(parseHostMessage(raw)).toBeNull();
  });
});

describe('parseInitializeResult', () => {
  const result = (hostContext?: unknown) => ({
    jsonrpc: '2.0',
    id: 1,
    result: { protocolVersion: '2026-01-26', ...(hostContext === undefined ? {} : { hostContext }) },
  });

  it('recognises our handshake response and parses its context', () => {
    expect(parseInitializeResult(result({ theme: 'dark' }), 1)).toEqual({
      hostContext: { theme: 'dark' },
    });
  });

  it('completes with null context when the result carries none we recognise', () => {
    expect(parseInitializeResult(result(), 1)).toEqual({ hostContext: null });
  });

  it('returns null for a different id, a missing result, or a non-object', () => {
    expect(parseInitializeResult(result({ theme: 'dark' }), 2)).toBeNull();
    expect(parseInitializeResult({ jsonrpc: '2.0', id: 1 }, 1)).toBeNull();
    expect(parseInitializeResult('garbage', 1)).toBeNull();
  });

  it('returns null rather than throwing for hostile input', () => {
    const hostileGetter = {
      jsonrpc: '2.0',
      id: 1,
      get result(): never {
        throw new Error('boom');
      },
    };
    const hostileProxy = new Proxy(
      {},
      {
        get(): never {
          throw new Error('boom');
        },
      },
    );
    expect(() => parseInitializeResult(hostileGetter, 1)).not.toThrow();
    expect(parseInitializeResult(hostileGetter, 1)).toBeNull();
    expect(() => parseInitializeResult(hostileProxy, 1)).not.toThrow();
    expect(parseInitializeResult(hostileProxy, 1)).toBeNull();
  });
});

describe('parseHostContextPatch', () => {
  it('returns null for a non-record or an object with no recognisable field', () => {
    expect(parseHostContextPatch(undefined)).toBeNull();
    expect(parseHostContextPatch('dark')).toBeNull();
    expect(parseHostContextPatch({ toolInfo: { tool: {} } })).toBeNull();
  });

  it('keeps only string-valued CSS variables', () => {
    expect(
      parseHostContextPatch({ styles: { variables: { '--ok': 'red', '--bad': 3 } } }),
    ).toEqual({ variables: { '--ok': 'red' } });
  });

  it('discards invalid locale and time-zone strings at the wire boundary', () => {
    expect(parseHostContextPatch({ locale: 'not_a_locale', timeZone: 'Mars/Olympus', theme: 'dark' }))
      .toEqual({ theme: 'dark' });
  });
});

describe('mergeHostContext', () => {
  it('seeds defaults only when there is no base yet', () => {
    expect(mergeHostContext(undefined, { displayMode: 'inline' })).toEqual({
      theme: 'light',
      variables: {},
      displayMode: 'inline',
    });
  });

  it('preserves earlier fields a later partial update does not mention', () => {
    const first = mergeHostContext(undefined, {
      theme: 'dark',
      variables: { '--a': '1' },
      maxHeight: 480,
    });
    const second = mergeHostContext(first, { displayMode: 'fullscreen' });
    expect(second).toEqual({
      theme: 'dark',
      variables: { '--a': '1' },
      maxHeight: 480,
      displayMode: 'fullscreen',
    });
  });

  it('replaces mentioned fields wholesale, including the variables set', () => {
    const first = mergeHostContext(undefined, { variables: { '--a': '1', '--b': '2' } });
    const second = mergeHostContext(first, { variables: { '--a': '9' } });
    expect(second.variables).toEqual({ '--a': '9' });
  });
});

describe('bridge mappers', () => {
  // McpAppBridge hands over the wire shape already validated; the same
  // flattening and canonicalisation applies as for a raw notification.
  it('projects a merged McpAppBridge host context onto ours as a complete patch', () => {
    const patch = hostContextPatchFromBridge({
      theme: 'dark',
      styles: { variables: { '--color-text-primary': 'white', display: 'none' }, css: { fonts: '@import x;' } },
      displayMode: 'pip',
      containerDimensions: { height: 320, maxWidth: 640 },
      safeAreaInsets: { top: 1, right: 2, bottom: 3, left: 4 },
      locale: 'de-de',
      timeZone: 'europe/berlin',
      platform: 'desktop',
      deviceCapabilities: { touch: true, hover: false },
      toolInfo: { id: 4, tool: { name: 'get_weather' } },
      userAgent: 'ignored',
    });
    expect(patch).toEqual({
      theme: 'dark',
      variables: { '--color-text-primary': 'white' },
      fontCss: '@import x;',
      displayMode: 'pip',
      maxHeight: 320,
      containerDimensions: { height: 320, maxWidth: 640 },
      safeAreaInsets: { top: 1, right: 2, bottom: 3, left: 4 },
      locale: 'de-DE',
      timeZone: 'Europe/Berlin',
      platform: 'desktop',
      touch: true,
      hover: false,
      toolName: 'get_weather',
    });
    expect(mergeHostContext(undefined, patch)).toMatchObject({ theme: 'dark', toolName: 'get_weather' });
  });

  it('yields an empty patch for a context with nothing we recognise, which merges to the seed', () => {
    expect(hostContextPatchFromBridge({ userAgent: 'x' })).toEqual({});
    expect(mergeHostContext(undefined, hostContextPatchFromBridge({}))).toEqual({ theme: 'light', variables: {} });
  });

  it('maps tool input, with and without arguments', () => {
    expect(toolInputFromBridge({ arguments: { q: 'a' } }, false))
      .toEqual({ kind: 'tool-input', payload: { q: 'a' }, partial: false });
    expect(toolInputFromBridge({}, true)).toEqual({ kind: 'tool-input', payload: undefined, partial: true });
  });

  it('maps a tool result, reporting an empty one as an undefined payload', () => {
    const result = { content: [{ type: 'text', text: 'ok' }] };
    expect(toolResultFromBridge(result)).toEqual({ kind: 'tool-result', payload: result });
    expect(toolResultFromBridge({ content: [] })).toEqual({ kind: 'tool-result', payload: undefined });
    const structured = { content: [], structuredContent: { rows: 3 } };
    expect(toolResultFromBridge(structured)).toEqual({ kind: 'tool-result', payload: structured });
  });

  it('bounds and trims a cancellation reason exactly as the raw parser does', () => {
    expect(toolCancelledFromBridge({})).toEqual({ kind: 'tool-cancelled' });
    expect(toolCancelledFromBridge({ reason: '  Stopped.  ' })).toEqual({ kind: 'tool-cancelled', reason: 'Stopped.' });
    expect(toolCancelledFromBridge({ reason: '   ' })).toEqual({ kind: 'tool-cancelled' });
    expect(toolCancelledFromBridge({ reason: 'x'.repeat(513) })).toEqual({ kind: 'tool-cancelled' });
  });
});
