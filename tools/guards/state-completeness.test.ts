import { describe, it, expect, beforeAll } from 'vitest';
import {
  getCatalog, assertStateCopy, REQUIRED_STATES, type SurfaceState, type StateCopy, type CatalogEntry,
} from '@ahling_dev/agent-ui-core';
import { findMissingStates } from './manifest-predicates.js';
import { loadRealCatalog } from './load-real-components.js';

describe('state completeness guard', () => {
  // See load-real-components.ts: loads every real component so getCatalog()
  // below is the real catalog, not a permanently-empty one.
  beforeAll(loadRealCatalog);

  it('every registered component declares all five states', () => {
    const failures = findMissingStates(getCatalog());
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('every registered component has copy that obeys the voice rules', () => {
    const failures: string[] = [];
    for (const entry of getCatalog()) {
      try {
        assertStateCopy(entry.states);
      } catch (error) {
        failures.push(`${entry.name}: ${(error as Error).message}`);
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });

  // getCatalog() above is non-vacuous now (see beforeAll), but only for
  // whatever's actually registered under components/. These call the exact
  // same findMissingStates/assertStateCopy used above, built from
  // CatalogEntry-shaped objects held only in memory -- nothing is registered
  // into the real catalog and no fixture files are created (`rm` is
  // deny-listed here and an earlier task left an undeletable scratch file behind).
  const validStates: Record<SurfaceState, StateCopy> = {
    loading: { title: 'Loading rows' },
    streaming: { title: 'Receiving rows' },
    empty: { title: 'No rows yet', action: 'Add a row' },
    error: { title: 'Could not load rows', action: 'Retry' },
    offline: { title: 'Disconnected', action: 'Reconnect' },
    ready: { title: 'Rows' },
  };

  it('flags an entry missing a required state', () => {
    const { offline, ...rest } = validStates;
    const entry = { name: 'ProbeCard', states: rest as typeof validStates };
    expect(findMissingStates([entry])).toEqual(['ProbeCard is missing "offline"']);
  });

  it('accepts an entry that declares all five states', () => {
    expect(findMissingStates([{ name: 'ProbeCard', states: validStates }])).toEqual([]);
  });

  it.each([
    ['apologetic copy', { error: { title: 'Sorry, something went wrong' } }, /apolog/i],
    ['vague error copy', { error: { title: 'An error occurred' } }, /vague/i],
    ['an empty state with no action', { empty: { title: 'No results' } }, /action/i],
  ])('flags %s via assertStateCopy', (_label, states, pattern) => {
    const failures: string[] = [];
    try {
      assertStateCopy(states);
    } catch (error) {
      failures.push((error as Error).message);
    }
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatch(pattern);
  });

  it('accepts copy that names what happened and what to do', () => {
    expect(() =>
      assertStateCopy({
        error: { title: 'Could not load rows', detail: 'The request timed out.', action: 'Retry' },
      }),
    ).not.toThrow();
  });

  // registerComponent's validate() call now rejects a cast-bypassed entry
  // with no `states` object before it reaches the registry, but this guard
  // still has to survive that shape defensively — reporting every required
  // state as missing — rather than throwing on `undefined[state]`.
  it('reports, rather than crashes on, an entry with no states object at all', () => {
    const entry = { name: 'ProbeCard' } as unknown as Pick<CatalogEntry, 'name' | 'states'>;
    expect(findMissingStates([entry])).toEqual(
      REQUIRED_STATES.map((state) => `ProbeCard is missing "${state}"`),
    );
  });
});
