import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { readCatalogSource } from './source.js';
import { callToolInProcess, toolStructuredContent } from './spawn-server.test-helper.js';

/**
 * `loadRuntimeCatalog` dynamically imports every built component module to
 * reach each entry's live Zod schema. That has to be proven against a REAL
 * child process (see `spawn-server.test-helper.ts` for why): this drives
 * `validate_props` — the tool that most directly exercises the loader — over
 * the actual `cli.js`.
 */
const source = readCatalogSource(join(import.meta.dirname, '../../dist'));

describe('the runtime catalog, through a real child process', () => {
  it('loads every entry: validate_props resolves a live schema for the last entry in the catalog, not just the first', () => {
    const last = source.catalog.components.at(-1);
    if (!last) throw new Error('the built catalog has no entries');
    const response = callToolInProcess('validate_props', { tag: last.tagName, props: {} });
    // Whether {} happens to satisfy this particular entry's schema is not the
    // point — either answer proves the schema loaded and ran. A tool ERROR
    // ("no catalog entry matches") is the one answer that would mean the
    // loader never reached this entry at all.
    const payload = toolStructuredContent(response);
    expect(payload['tag']).toBe(last.tagName);
    expect(typeof payload['valid']).toBe('boolean');
  });

  it('reports every issue by field path for props that violate a real schema', () => {
    const response = callToolInProcess('validate_props', { tag: 'aui-tool-call-card', props: { state: 'not-a-real-state' } });
    const payload = toolStructuredContent(response);
    expect(payload['valid']).toBe(false);
    const issues = payload['issues'] as { path: string; message: string }[];
    expect(issues.some((issue) => issue.path === 'state')).toBe(true);
  });
});
