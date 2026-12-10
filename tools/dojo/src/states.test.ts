import { describe, expect, it } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { DOJO_PANELS, DOJO_STATE_COPY, missingStates } from './states.js';

/**
 * The dojo is a build output, not a catalog entry, so
 * `tools/guards/state-completeness.test.ts` never looks at it. That is exactly
 * why this file exists: a playground demonstrating the five-state rule while
 * breaking it would be worse than no playground.
 *
 * The validator is the library's own (`packages/core/src/states.ts:45`), not a
 * local restatement — `:39` rejects a vague error title and `:61` rejects an
 * empty state with no action, and both of those are the rules that actually
 * matter here.
 *
 * Proven red first (transcript in the PR): replacing the scenarios panel's
 * `empty.action` with `undefined` fails "every panel's copy passes the
 * library's own validator" with the library's own message.
 */
describe('the dojo obeys the state rules it demonstrates', () => {
  it.each(DOJO_PANELS)("every one of %s's states passes the library's own validator", (panel) => {
    expect(() => assertStateCopy({ ...DOJO_STATE_COPY[panel] })).not.toThrow();
  });

  it.each(DOJO_PANELS)('%s declares all five required states plus ready', (panel) => {
    expect(missingStates(DOJO_STATE_COPY[panel])).toEqual([]);
    expect(DOJO_STATE_COPY[panel].ready.title).not.toBe('');
  });

  it('every empty state names something a person can do', () => {
    for (const panel of DOJO_PANELS) {
      expect(DOJO_STATE_COPY[panel].empty.action, `${panel}.empty needs an action`).toBeTruthy();
    }
  });

  it('the scenarios empty state names the missing thing, not a generic void', () => {
    const empty = DOJO_STATE_COPY.scenarios.empty;
    expect(`${empty.title} ${empty.detail ?? ''}`).toContain('index');
    expect(empty.action).toContain('docs:dojo');
  });

  it('no error state is vague, measured by the rule rather than by taste', () => {
    // `assertStateCopy` only inspects the `error` key of the record it is
    // handed, so each panel's error copy is submitted on its own — a pass on
    // the whole record would not prove this one.
    for (const panel of DOJO_PANELS) {
      expect(() => assertStateCopy({ error: DOJO_STATE_COPY[panel].error })).not.toThrow();
    }
    expect(REQUIRED_STATES).toContain('error');
  });
});
