import { describe, it, expect, beforeAll } from 'vitest';
import { z } from 'zod';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import { findMissingPersonalization, findUndescribedPersonalizationProps } from './manifest-predicates.js';
import { loadRealCatalog } from './load-real-components.js';

describe('personalization guard', () => {
  // See load-real-components.ts: loads every real component so getCatalog()
  // below is the real catalog, not a permanently-empty one.
  beforeAll(loadRealCatalog);

  it('every component declares a personalization schema or explicitly opts out', () => {
    const failures = findMissingPersonalization(getCatalog());
    expect(
      failures,
      `neither declared nor opted out (use "personalization: null"): ${failures.join(', ')}`,
    ).toEqual([]);
  });

  it('every declared personalization prop has a .describe()', () => {
    const failures = findUndescribedPersonalizationProps(getCatalog());
    expect(failures, `undescribed personalization: ${failures.join(', ')}`).toEqual([]);
  });

  // getCatalog() above is non-vacuous now (see beforeAll), but only for
  // whatever's actually registered under components/. These call the exact
  // same functions used above to prove the predicate tells apart the three
  // legal shapes of `personalization` -- built in memory, nothing registered,
  // no fixture files.
  it.each([
    ['undefined -- neither declared nor opted out', undefined, true],
    ['null -- explicit opt-out', null, false],
    ['a declared schema', z.object({ tone: z.string().describe('Preferred tone.') }), false],
  ] as const)('personalization: %s', (_label, personalization, shouldFail) => {
    const failures = findMissingPersonalization([{ name: 'ProbeCard', personalization }]);
    expect(failures.length > 0).toBe(shouldFail);
  });

  it('flags an entry with an undescribed personalization prop', () => {
    expect(
      findUndescribedPersonalizationProps([
        { name: 'ProbeCard', personalization: z.object({ tone: z.string() }) },
      ]),
    ).toEqual(['ProbeCard.tone']);
  });

  it('accepts an entry whose personalization props are all described', () => {
    expect(
      findUndescribedPersonalizationProps([
        { name: 'ProbeCard', personalization: z.object({ tone: z.string().describe('Preferred tone.') }) },
      ]),
    ).toEqual([]);
  });

  // A cast can produce a `personalization` value that is truthy (so it isn't
  // caught by the `undefined`/`null` check above) but not a real ZodObject —
  // no `.shape`. The guard has to report the entry rather than crash on
  // Object.entries(undefined).
  it('reports, rather than crashes on, a truthy personalization value with no .shape', () => {
    const entry = { name: 'ProbeCard', personalization: {} } as unknown as {
      name: string;
      personalization: ReturnType<typeof z.object> | null | undefined;
    };
    expect(findUndescribedPersonalizationProps([entry])).toEqual(['ProbeCard']);
  });
});
