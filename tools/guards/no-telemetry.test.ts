import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { collectFiles, REPO_ROOT } from './source-scan.js';
import { findNetworkCalls, NETWORK_TOKENS, type NetworkCallAllowEntry } from './no-telemetry.js';

// Empty today: an investigation of packages/*/src (see NETWORK_TOKENS' grep
// pattern run over the whole tree) found no legitimate network-capable call
// site to allow -- every component and adapter is a pure DOM/data transform.
// A future real exception goes here with a one-line reason, per entry.
const ALLOWLIST: NetworkCallAllowEntry[] = [];

describe('no-telemetry guard (U-038)', () => {
  it('names every network-capable primitive it polices', () => {
    const labels = NETWORK_TOKENS.map((t) => t.label);
    expect(labels).toEqual([
      'fetch(',
      'XMLHttpRequest',
      'navigator.sendBeacon',
      'new WebSocket(',
      'EventSource(',
      'new Image( with a later .src assignment',
    ]);
  });

  it('no package source makes a network-capable call outside the allowlist', () => {
    const files = ['tokens', 'core', 'ag-ui', 'a2ui', 'mcp-apps'].flatMap((pkg) =>
      collectFiles(`packages/${pkg}/src`, ['.ts']),
    );
    // Non-vacuity: a guard scanning an empty list passes forever.
    expect(files.length).toBeGreaterThan(0);
    const findings = findNetworkCalls(files, (p) => readFileSync(p, 'utf8'), ALLOWLIST);
    expect(findings, `network-capable calls in package source:\n${findings.join('\n')}`).toEqual([]);
  });

  it('the allowlist only ever narrows a real finding, never widens the scan', () => {
    // If this ever fails, an allowlist entry names a file/token pair that
    // the scan does not actually flag -- dead allowlisting, which hides a
    // guard that quietly stopped checking something.
    for (const entry of ALLOWLIST) {
      const findings = findNetworkCalls([entry.path], (p) => readFileSync(p, 'utf8'), []);
      expect(findings.some((f) => f.includes(entry.token))).toBe(true);
    }
  });

  // --- Red proof: plant each violation against an in-memory fixture and
  // confirm the scanner (with an empty allowlist) flags it. This is the
  // guard's own regression coverage, independent of anything in the real
  // catalog currently containing a violation or not.
  it.each([
    ['fetch(', "await fetch('/api/x')", true],
    ['fetch(', "const label = 'no fetch() here, just a comment mention'", true], // still a literal match -- documents the guard is string-based, not semantic
    ['XMLHttpRequest', 'const xhr = new XMLHttpRequest();', true],
    ['navigator.sendBeacon', "navigator.sendBeacon('/collect', payload);", true],
    ['new WebSocket(', "const ws = new WebSocket('wss://example.com');", true],
    ['EventSource(', "const es = new EventSource('/stream');", true],
    ['Image beacon', "const px = new Image(); px.src = 'https://example.com/pixel.gif';", true],
    ['clean file', "export function add(a: number, b: number) { return a + b; }", false],
  ])('%s: %j flags=%s', (_label, contents, shouldFlag) => {
    const findings = findNetworkCalls(['packages/core/src/fixture.ts'], () => contents, []);
    expect(findings.length > 0).toBe(shouldFlag);
  });

  it('does not flag a standalone `new Image()` with no later .src assignment', () => {
    const findings = findNetworkCalls(
      ['packages/core/src/fixture.ts'],
      () => "const decoyOnly = new Image();",
      [],
    );
    expect(findings).toEqual([]);
  });

  it('skips test files even when they contain the planted violation', () => {
    const findings = findNetworkCalls(
      ['packages/core/src/fixture.test.ts'],
      () => "await fetch('/api/x')",
      [],
    );
    expect(findings).toEqual([]);
  });

  it('an allowlisted path/token pair is not reported', () => {
    const allow: NetworkCallAllowEntry[] = [
      { path: 'packages/core/src/fixture.ts', token: 'fetch(', reason: 'test fixture proof' },
    ];
    const findings = findNetworkCalls(
      ['packages/core/src/fixture.ts'],
      () => "await fetch('/api/x')",
      allow,
    );
    expect(findings).toEqual([]);
  });

  it('REPO_ROOT resolves (sanity for the real-source scan above)', () => {
    expect(REPO_ROOT.length).toBeGreaterThan(0);
  });
});
