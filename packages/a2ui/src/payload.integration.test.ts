/**
 * Excluded from packages/a2ui's tsconfig `include` (see its `exclude`), for the
 * same reason catalog.integration.test.ts is: it imports from `tools/`, and
 * `tools` already references this package — the reverse edge would make the
 * project graph cyclic. Vitest resolves it at runtime; `tsc -b` never sees it.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { getCatalog, resetCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from '../../../tools/guards/load-real-components.js';
import { toA2UICatalog } from './catalog.js';
import { validateA2UICatalog } from './wire.js';
import { samplePayload } from './payload.js';

beforeAll(async () => {
  resetCatalog();
  await loadRealCatalog();
});

describe('every real catalog entry', () => {
  it('produces a valid A2UI component definition', () => {
    const catalog = toA2UICatalog(getCatalog());
    expect(Object.keys(catalog).length).toBeGreaterThanOrEqual(5);
    expect(validateA2UICatalog(catalog)).toEqual([]);
  });

  it('has a props schema that accepts an instance of itself', () => {
    const entries = getCatalog();
    expect(entries.length).toBeGreaterThanOrEqual(5);
    const failures: string[] = [];
    for (const entry of entries) {
      const result = entry.props.safeParse(samplePayload(entry.props));
      if (!result.success) {
        failures.push(`${entry.name}: ${result.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
      }
    }
    expect(failures, `unsatisfiable props schemas:\n${failures.join('\n')}`).toEqual([]);
  });

  it('has a personalization schema that accepts an instance of itself, when it declares one', () => {
    const withPersonalization = getCatalog().filter((e) => e.personalization !== null);
    expect(withPersonalization.length).toBeGreaterThan(0);
    const failures: string[] = [];
    for (const entry of withPersonalization) {
      const schema = entry.personalization!;
      const result = schema.safeParse(samplePayload(schema));
      if (!result.success) failures.push(`${entry.name}: ${result.error.issues[0]?.message}`);
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });
});
