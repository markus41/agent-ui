import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_GRANTED_CAPABILITIES,
  MCP_APP_CAPABILITIES,
  MCP_APP_CAPABILITY_LABEL_LIMIT,
  MCP_APP_CAPABILITY_SUMMARIES,
  MCP_APP_HOST_CHANNEL,
  STRICT_SANDBOX_TOKENS,
  SUPPORTED_RENDER_MODES,
  buildSandboxTokens,
  createAuditRecord,
  createMcpAppHostPlan,
  isMcpAppCapability,
  isSupportedRenderMode,
  parseCapabilityLabels,
  parseCapabilityList,
  parseHostReport,
  partitionCapabilities,
  toHostReport,
  withHostCsp,
} from './host.js';
import { buildMcpAppCsp, createUiResource } from './server.js';

const DOCUMENT = '<!doctype html><html><head><title>Fixture</title></head><body>ok</body></html>';

/**
 * The consent vocabulary, read out of the guard that polices it rather than
 * copied.
 *
 * `tools/guards/consent-boundary.test.ts` exports `CONSENT_PHRASES`, but
 * importing a Vitest spec from another spec registers its suites in this file's
 * run -- and that one declares `@vitest-environment jsdom`, which this file does
 * not. Reading the literal source text is the same technique
 * `tools/guards/component-reachability.test.ts` uses on
 * `scripts/package-config.mts`, and for the same reason: the thing being
 * asserted IS the source text, and it cannot drift from a copy that does not
 * exist.
 */
function consentPhrases(): string[] {
  const source = readFileSync(
    join(import.meta.dirname, '../../../tools/guards/consent-boundary.test.ts'),
    'utf8',
  );
  const block = /export const CONSENT_PHRASES = \[([\s\S]*?)\] as const;/u.exec(source);
  if (!block?.[1]) throw new Error('CONSENT_PHRASES not found in tools/guards/consent-boundary.test.ts');
  const phrases = [...block[1].matchAll(/'([^']+)'|"([^"]+)"/gu)].map((match) => match[1] ?? match[2] ?? '');
  if (phrases.length === 0) throw new Error('CONSENT_PHRASES parsed to an empty list');
  return phrases;
}

function resource(options: Parameters<typeof createUiResource>[0] = { uri: 'ui://aui/probe', name: 'Probe', text: DOCUMENT }) {
  return createUiResource(options);
}

describe('capability taxonomy', () => {
  it('grants nothing by default', () => {
    expect(DEFAULT_GRANTED_CAPABILITIES).toEqual([]);
    expect(Object.isFrozen(DEFAULT_GRANTED_CAPABILITIES)).toBe(true);
  });

  it('has no wildcard, because a wildcard is how a capability set stops being a decision', () => {
    expect(MCP_APP_CAPABILITIES).not.toContain('*');
    expect(MCP_APP_CAPABILITIES).not.toContain('all');
  });

  it('summarises every capability, so a host disclosure can never be partial', () => {
    for (const capability of MCP_APP_CAPABILITIES) {
      expect(MCP_APP_CAPABILITY_SUMMARIES[capability], capability).toMatch(/\S/);
    }
    expect(Object.keys(MCP_APP_CAPABILITY_SUMMARIES).sort()).toEqual([...MCP_APP_CAPABILITIES].sort());
  });

  /**
   * The reason the ids read `commit-edits-on-grant` rather than the obvious
   * `write-after-confirmation`. `tools/guards/consent-boundary.test.ts` matches
   * consent vocabulary as a SUBSTRING over the enum values a catalog event
   * declares, so an id carrying the word "confirm" or "approve" would make
   * `aui-app-host` read to that guard as a second consent gate. Asserting it
   * here rather than only there means a future capability id fails in this
   * package, next to the list it belongs to.
   */
  it('names no capability in the vocabulary of consent', () => {
    const phrases = consentPhrases();
    // Non-vacuity: a regex that parsed nothing would report a clean list.
    expect(phrases).toContain('approve');
    expect(phrases).toContain('confirm');
    const offenders = MCP_APP_CAPABILITIES.filter((capability) =>
      phrases.some((phrase) => capability.includes(phrase)),
    );
    expect(
      offenders,
      `${offenders.join(', ')} would make aui-app-host read as a consent gate to ` +
        'tools/guards/consent-boundary.test.ts. Name the reach, never the verdict.',
    ).toEqual([]);
  });

  it('recognises exactly the declared ids', () => {
    for (const capability of MCP_APP_CAPABILITIES) expect(isMcpAppCapability(capability)).toBe(true);
    for (const other of ['', 'read-everything', '__proto__', 42, null, undefined]) {
      expect(isMcpAppCapability(other)).toBe(false);
    }
  });
});

describe('parseCapabilityLabels', () => {
  it('keeps known ids, trimmed and whitespace-collapsed, in declared order', () => {
    const labels = parseCapabilityLabels({
      'invoke-host-tool': '  Send replies\n you choose ',
      'read-workspace-state': 'Read your messages',
    });
    expect(labels).toEqual({
      'read-workspace-state': 'Read your messages',
      'invoke-host-tool': 'Send replies you choose',
    });
    expect(Object.keys(labels)).toEqual(['read-workspace-state', 'invoke-host-tool']);
    expect(Object.isFrozen(labels)).toBe(true);
  });

  it('drops unknown ids, prototype keys, non-strings and blank labels', () => {
    const hostile = JSON.parse(
      '{"read-everything":"x","__proto__":"y","propose-edits":"   ","start-download":42,"open-external-link":"Open links"}',
    ) as unknown;
    expect(parseCapabilityLabels(hostile)).toEqual({ 'open-external-link': 'Open links' });
  });

  it('reads the JSON attribute form and refuses anything that is not an object', () => {
    expect(parseCapabilityLabels('{"propose-edits":"Draft replies"}')).toEqual({
      'propose-edits': 'Draft replies',
    });
    for (const other of ['not json', '["propose-edits"]', null, undefined, 7, ['Draft']]) {
      expect(parseCapabilityLabels(other)).toEqual({});
    }
  });

  it('strips invisible direction controls so a label cannot reorder the mark beside it', () => {
    const controls = '‎‏‪‫‬‭‮⁦⁧⁨⁩';
    expect(
      parseCapabilityLabels({ 'propose-edits': `‮Draft${controls} replies⁩` })['propose-edits'],
    ).toBe('Draft replies');
    expect(parseCapabilityLabels({ 'start-download': `  ${controls}  ` })).toEqual({});
  });

  it('bounds a label without splitting a surrogate pair', () => {
    const label = parseCapabilityLabels({ 'propose-edits': '\u{1F4E8}'.repeat(500) })['propose-edits'] ?? '';
    expect(Array.from(label)).toHaveLength(MCP_APP_CAPABILITY_LABEL_LIMIT);
    expect(label.endsWith('...')).toBe(true);
    expect(label).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u);
  });
});

describe('parseCapabilityList', () => {
  it('reads arrays, whitespace lists and comma lists alike', () => {
    expect(parseCapabilityList(['propose-edits'])).toEqual(['propose-edits']);
    expect(parseCapabilityList('propose-edits invoke-host-tool')).toEqual([
      'propose-edits',
      'invoke-host-tool',
    ]);
    expect(parseCapabilityList('propose-edits, invoke-host-tool')).toEqual([
      'propose-edits',
      'invoke-host-tool',
    ]);
  });

  it('drops unknown ids rather than refusing the whole list', () => {
    expect(parseCapabilityList(['propose-edits', 'read-everything'])).toEqual(['propose-edits']);
  });

  it('collapses duplicates and returns the declared order, not the input order', () => {
    expect(parseCapabilityList(['invoke-host-tool', 'propose-edits', 'invoke-host-tool'])).toEqual([
      'propose-edits',
      'invoke-host-tool',
    ]);
  });

  it('is total: no input shape throws', () => {
    for (const input of [null, undefined, 0, {}, [[]], [{ toString() { throw new Error('no'); } }]]) {
      expect(() => parseCapabilityList(input)).not.toThrow();
    }
  });
});

describe('partitionCapabilities', () => {
  it('grants only what the host already granted', () => {
    expect(
      partitionCapabilities(['propose-edits', 'commit-edits-on-grant'], ['propose-edits']),
    ).toEqual({ granted: ['propose-edits'], blocked: ['commit-edits-on-grant'] });
  });

  it('blocks everything against the default grant list', () => {
    const { granted, blocked } = partitionCapabilities(
      [...MCP_APP_CAPABILITIES],
      DEFAULT_GRANTED_CAPABILITIES,
    );
    expect(granted).toEqual([]);
    expect(blocked).toEqual([...MCP_APP_CAPABILITIES]);
  });
});

describe('sandbox tokens', () => {
  /**
   * The single most important assertion in this file. `allow-scripts` plus
   * `allow-same-origin` gives the framed document its own real origin back,
   * which voids the isolation the host element exists to provide -- so the
   * absence is asserted, not just the presence.
   */
  it('never emits allow-same-origin alongside allow-scripts', () => {
    expect(STRICT_SANDBOX_TOKENS).toContain('allow-scripts');
    expect(STRICT_SANDBOX_TOKENS).not.toContain('allow-same-origin');
    expect(buildSandboxTokens()).toBe('allow-scripts');
    expect(buildSandboxTokens()).not.toContain('same-origin');
  });
});

describe('render modes', () => {
  it('names the two later modes without claiming them', () => {
    expect(SUPPORTED_RENDER_MODES).toEqual(['sandboxed-iframe', 'structured']);
    expect(isSupportedRenderMode('remote-dom')).toBe(false);
    expect(isSupportedRenderMode('safe-html')).toBe(false);
    expect(isSupportedRenderMode('sandboxed-iframe')).toBe(true);
  });
});

describe('withHostCsp', () => {
  it('puts the policy ahead of everything the document might run', () => {
    const policed = withHostCsp(DOCUMENT, buildMcpAppCsp());
    expect(policed.indexOf('http-equiv')).toBeLessThan(policed.indexOf('<title>'));
    expect(policed).toContain(buildMcpAppCsp());
  });

  it('escapes a quote rather than letting a policy break out of the attribute', () => {
    expect(withHostCsp(DOCUMENT, 'default-src "x"')).toContain('content="default-src &quot;x&quot;"');
  });

  it('refuses a document with no head, instead of silently shipping an unpoliced one', () => {
    expect(() => withHostCsp('<!doctype html><html><body>x</body></html>', 'default-src \'none\'')).toThrow(
      /no <head>/u,
    );
  });
});

describe('createMcpAppHostPlan', () => {
  it('takes its policy from the resource declaration, through the builders', () => {
    const { resource: descriptor, content } = resource({
      uri: 'ui://aui/probe',
      name: 'Probe',
      text: DOCUMENT,
      csp: { connectDomains: ['https://api.example.com'] },
      permissions: { clipboardWrite: {} },
      prefersBorder: true,
    });
    const plan = createMcpAppHostPlan({ descriptor, content });
    expect(plan.csp).toBe(buildMcpAppCsp({ connectDomains: ['https://api.example.com'] }));
    expect(plan.allow).toBe('clipboard-write');
    expect(plan.sandbox).toBe('allow-scripts');
    expect(plan.prefersBorder).toBe(true);
    expect(plan.document).toContain(plan.csp);
    expect(plan.resourceUri).toBe('ui://aui/probe');
  });

  /**
   * The claim `SUPPORT.md` makes about this library, checked from the host
   * side: a resource that declares nothing gets the spec's restrictive default,
   * not a permissive one.
   */
  it("gives an undeclared resource connect-src 'none'", () => {
    const { resource: descriptor, content } = resource();
    const plan = createMcpAppHostPlan({ descriptor, content });
    expect(plan.csp).toContain("connect-src 'none'");
    expect(plan.csp).toContain("default-src 'none'");
    expect(plan.allow).toBe('');
  });

  it('adds data: fonts only on the host option, never from the resource', () => {
    const { resource: descriptor, content } = resource();
    expect(createMcpAppHostPlan({ descriptor, content }).csp).toContain("font-src 'self';");
    const plan = createMcpAppHostPlan({ descriptor, content, csp: { allowDataFonts: true } });
    expect(plan.csp).toContain("font-src 'self' data:;");
    expect(plan.document).toContain(plan.csp);
    const smuggled = { ...descriptor, _meta: { ui: { csp: { allowDataFonts: true } } } } as never;
    expect(() => createMcpAppHostPlan({ descriptor: smuggled, content }))
      .toThrow(/Unknown MCP Apps CSP field/);
  });

  it('refuses a descriptor and content that do not belong together', () => {
    const a = resource();
    const b = resource({ uri: 'ui://aui/other', name: 'Other', text: DOCUMENT });
    expect(() => createMcpAppHostPlan({ descriptor: a.resource, content: b.content })).toThrow(
      /does not belong/u,
    );
  });

  it('refuses a resource that is not the MCP Apps profile', () => {
    const { resource: descriptor, content } = resource();
    expect(() =>
      createMcpAppHostPlan({
        descriptor: { ...descriptor, mimeType: 'text/html' as typeof descriptor.mimeType },
        content,
      }),
    ).toThrow(/profile mime type/u);
  });

  it('accepts a base64 resource body', () => {
    const blob = Buffer.from(DOCUMENT, 'utf8').toString('base64');
    const { resource: descriptor, content } = resource({ uri: 'ui://aui/probe', name: 'Probe', blob });
    const plan = createMcpAppHostPlan({ descriptor, content });
    expect(plan.document).toContain('<title>Fixture</title>');
  });
});

describe('parseHostReport', () => {
  const ready = { channel: MCP_APP_HOST_CHANNEL, kind: 'ready' };

  it('reads the three reports a host surface can act on', () => {
    expect(parseHostReport(ready)).toEqual({ kind: 'ready' });
    expect(
      parseHostReport({
        channel: MCP_APP_HOST_CHANNEL,
        kind: 'capability-request',
        capability: 'propose-edits',
        requestId: 'r1',
        reason: 'suggest a change',
      }),
    ).toEqual({ kind: 'capability-request', capability: 'propose-edits', requestId: 'r1', reason: 'suggest a change' });
    expect(parseHostReport({ channel: MCP_APP_HOST_CHANNEL, kind: 'error', reason: 'threw' })).toEqual({
      kind: 'error',
      reason: 'threw',
    });
  });

  it('ignores every message that is not on its channel', () => {
    expect(parseHostReport({ kind: 'ready' })).toBeNull();
    expect(parseHostReport({ channel: 'other', kind: 'ready' })).toBeNull();
  });

  it('refuses an unknown capability rather than passing it through', () => {
    expect(
      parseHostReport({
        channel: MCP_APP_HOST_CHANNEL,
        kind: 'capability-request',
        capability: 'read-everything',
        requestId: 'r1',
        reason: 'x',
      }),
    ).toBeNull();
  });

  it('bounds the strings a hostile app can send', () => {
    const long = 'x'.repeat(10_000);
    expect(parseHostReport({ channel: MCP_APP_HOST_CHANNEL, kind: 'error', reason: long })).toBeNull();
    expect(
      parseHostReport({
        channel: MCP_APP_HOST_CHANNEL,
        kind: 'capability-request',
        capability: 'propose-edits',
        requestId: long,
        reason: 'x',
      }),
    ).toBeNull();
  });

  /**
   * Totality, proven against the shapes that actually break a naive parser:
   * a throwing getter, a prototype-pollution key, and a primitive. The sender
   * is a document the host does not control, so a parser that can throw hands
   * it a way to take the host surface down.
   */
  it('returns null for anything malformed, including input that throws while being read', () => {
    const hostile = {
      channel: MCP_APP_HOST_CHANNEL,
      kind: 'ready',
      get boom(): never {
        throw new Error('gotcha');
      },
    };
    expect(() => parseHostReport(hostile)).not.toThrow();
    expect(parseHostReport(hostile)).toBeNull();
    expect(parseHostReport(JSON.parse('{"channel":"aui-app-host","kind":"ready","__proto__":{"x":1}}'))).toBeNull();
    for (const input of [null, undefined, 0, 'ready', [], () => undefined]) {
      expect(parseHostReport(input)).toBeNull();
    }
  });
});

describe('toHostReport', () => {
  it('maps the view initialized notification onto ready', () => {
    expect(toHostReport({ jsonrpc: '2.0', method: 'ui/notifications/initialized' })).toEqual({ kind: 'ready' });
  });

  it('maps an open-link request onto the capability the host decides over', () => {
    expect(
      toHostReport({ jsonrpc: '2.0', id: 7, method: 'ui/open-link', params: { url: 'https://example.com/doc' } }),
    ).toEqual({
      kind: 'capability-request',
      capability: 'open-external-link',
      requestId: '7',
      reason: 'https://example.com/doc',
    });
  });

  it('says "not mine" rather than "malformed" for traffic a host surface cannot act on', () => {
    expect(toHostReport({ jsonrpc: '2.0', id: 1, method: 'ui/update-model-context' })).toBeNull();
    expect(toHostReport('nonsense')).toBeNull();
  });
});

describe('createAuditRecord', () => {
  it('freezes the record, because an audit line a caller can edit is not one', () => {
    const record = createAuditRecord({
      resourceUri: 'ui://aui/probe',
      capability: 'propose-edits',
      outcome: 'blocked',
      requestId: 'r1',
      atMs: 0,
    });
    expect(Object.isFrozen(record)).toBe(true);
  });

  /**
   * A packaging constraint, not a preference: `scripts/build-nuget.mjs` maps
   * anything that is not a string, number or boolean to an opaque
   * `JsonElement`, which a Blazor consumer then parses by hand. Asserting the
   * shape here catches a nested field before `pnpm verify:nuget` does, on the
   * integration tree, after this lane's gate was green.
   */
  it('carries flat scalars only, so it crosses the generated .NET boundary typed', () => {
    const record = createAuditRecord({
      resourceUri: 'ui://aui/probe',
      capability: 'propose-edits',
      outcome: 'used',
      requestId: 'r1',
      atMs: 1,
    });
    for (const [key, value] of Object.entries(record)) {
      expect(['string', 'number', 'boolean'], key).toContain(typeof value);
    }
  });
});
