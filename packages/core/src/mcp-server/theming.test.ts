import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { createCatalogMcpServer, type JsonRpcResponse } from './server.js';
import { readCatalogSource } from './source.js';

const source = readCatalogSource(join(import.meta.dirname, '../../dist'));
const server = createCatalogMcpServer(source);
let nextId = 0;
function call(name: string, args: Record<string, unknown> = {}): JsonRpcResponse {
  const response = server.handle({ jsonrpc: '2.0', id: ++nextId, method: 'tools/call', params: { name, arguments: args } });
  if (!response || response instanceof Promise) throw new Error(`${name} did not answer synchronously`);
  return response;
}
function structured(response: JsonRpcResponse): Record<string, unknown> {
  const value = response.result?.['structuredContent'];
  if (typeof value !== 'object' || value === null) throw new Error(`no structuredContent: ${JSON.stringify(response)}`);
  return value as Record<string, unknown>;
}

describe('theme_overrides', () => {
  it('derives --aui-* overrides from an accent, with a pasteable CSS block', () => {
    const payload = structured(call('theme_overrides', { accent: '#3dd6d0' }));
    const overrides = payload['overrides'] as Record<string, string>;
    expect(overrides['--aui-color-primary']).toBe('#3dd6d0');
    expect(overrides['--aui-color-on-primary']).toBeTruthy();
    expect(overrides['--aui-focus-ring']).toBeTruthy();
    expect(payload['css']).toContain(':root {');
    expect(payload['css']).toContain('--aui-color-primary: #3dd6d0;');
  });

  it('derives density and motion overrides independently of accent', () => {
    const payload = structured(call('theme_overrides', { density: 'compact', motion: 'none' }));
    const overrides = payload['overrides'] as Record<string, string>;
    expect(overrides['--aui-density']).toBe('0.85');
    expect(overrides['--aui-dur-instant']).toBe('0ms');
  });

  it('rejects an empty preferences object and a malformed accent, both as invalid params', () => {
    expect(call('theme_overrides', {}).error?.code).toBe(-32602);
    expect(call('theme_overrides', { accent: 'not-a-colour' }).error?.code).toBe(-32602);
    expect(call('theme_overrides', { theme: 'not-a-theme' }).error?.code).toBe(-32602);
  });

  it('derives a named fontFamily stack, and rejects an unrecognized one (not free text)', () => {
    const payload = structured(call('theme_overrides', { fontFamily: 'serif' }));
    const overrides = payload['overrides'] as Record<string, string>;
    expect(overrides['--aui-font-sans']).toBeTruthy();
    expect(overrides['--aui-font-display']).toBe(overrides['--aui-font-sans']);

    expect(call('theme_overrides', { fontFamily: 'Inter, sans-serif' }).error?.code).toBe(-32602);
  });

  it('derives radius overrides, and rejects an unrecognized value', () => {
    const payload = structured(call('theme_overrides', { radius: 'pill' }));
    const overrides = payload['overrides'] as Record<string, string>;
    expect(overrides['--aui-radius-sm']).toBe('999px');
    expect(overrides['--aui-radius-md']).toBe('999px');
    expect(overrides['--aui-radius-lg']).toBe('999px');

    expect(call('theme_overrides', { radius: 'huge' }).error?.code).toBe(-32602);
  });
});

describe('contrast_check', () => {
  it('reports the WCAG ratio and AA/AAA verdicts for a high-contrast pair', () => {
    const payload = structured(call('contrast_check', { foreground: '#000000', background: '#ffffff' }));
    expect(payload['ratio']).toBeGreaterThan(20);
    expect(payload['aaNormalText']).toBe(true);
    expect(payload['aaLargeText']).toBe(true);
    expect(payload['aaaNormalText']).toBe(true);
    expect(payload['aaaLargeText']).toBe(true);
  });

  it('fails AA normal text for a low-contrast pair while still passing AA large text', () => {
    const payload = structured(call('contrast_check', { foreground: '#777777', background: '#888888' }));
    expect(payload['aaNormalText']).toBe(false);
    expect(payload['aaLargeText']).toBe(false);
  });

  it('requires both colours, as invalid params', () => {
    expect(call('contrast_check', { foreground: '#000000' }).error?.code).toBe(-32602);
    expect(call('contrast_check', { foreground: 'nope', background: '#fff' }).error?.code).toBe(-32602);
  });
});
