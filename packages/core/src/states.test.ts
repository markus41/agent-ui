import { describe, it, expect } from 'vitest';
import { SURFACE_STATES, REQUIRED_STATES, assertStateCopy } from './states.js';

describe('surface states', () => {
  it('requires the five designed states', () => {
    expect([...REQUIRED_STATES].sort()).toEqual(
      ['empty', 'error', 'loading', 'offline', 'streaming'],
    );
  });

  it('treats ready as implicit, not required', () => {
    expect(SURFACE_STATES).toContain('ready');
    expect(REQUIRED_STATES).not.toContain('ready');
  });

  it('accepts copy that states what happened and what to do', () => {
    expect(() =>
      assertStateCopy({
        error: { title: 'Could not load rows', detail: 'The request timed out.', action: 'Retry' },
      }),
    ).not.toThrow();
  });

  it('rejects apologetic error copy', () => {
    expect(() =>
      assertStateCopy({ error: { title: 'Sorry, something went wrong' } }),
    ).toThrow(/apolog/i);
  });

  it('rejects vague error copy', () => {
    expect(() =>
      assertStateCopy({ error: { title: 'An error occurred' } }),
    ).toThrow(/vague/i);
  });

  it('accepts error copy that names exactly what failed', () => {
    expect(() =>
      assertStateCopy({ error: { title: 'Upload failed', action: 'Retry' } }),
    ).not.toThrow();
    expect(() =>
      assertStateCopy({ error: { title: 'Payment failed', action: 'Retry' } }),
    ).not.toThrow();
  });

  it('still rejects a bare "Failed" with nothing named', () => {
    expect(() => assertStateCopy({ error: { title: 'Failed' } })).toThrow(/vague/i);
    expect(() => assertStateCopy({ error: { title: 'Failed.' } })).toThrow(/vague/i);
  });

  it('requires an empty state to invite an action', () => {
    expect(() => assertStateCopy({ empty: { title: 'No results' } })).toThrow(/action/i);
    expect(() =>
      assertStateCopy({ empty: { title: 'No rows yet', action: 'Add a row' } }),
    ).not.toThrow();
  });
});
