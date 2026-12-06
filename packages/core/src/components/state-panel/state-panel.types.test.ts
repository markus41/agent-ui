import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { StatePanelEntry, type StateChange, type StateField } from './state-panel.js';

type Props = z.infer<typeof StatePanelEntry.props>;

describe('StatePanel json prop types', () => {
  it('accepts a literal shaped like StateField where fields is expected', () => {
    const field: StateField = {
      id: '/revision',
      path: '/revision',
      value: '2',
      change: 'changed',
      conflict: false,
    };
    expectTypeOf(field).toMatchTypeOf<Props['fields'][number]>();

    // @ts-expect-error -- a row's value is already-rendered text, never a number.
    const badField: StateField = { id: '/revision', path: '/revision', value: 2 };
    void badField;
  });

  it('accepts a literal shaped like StateChange where changes is expected', () => {
    const change: StateChange = {
      id: 'c1',
      path: '/draft/title',
      change: 'added',
      at: '14:02',
    };
    expectTypeOf(change).toMatchTypeOf<Props['changes'][number]>();

    // @ts-expect-error -- "moved" is not one of the four change kinds.
    const badChange: StateChange = { id: 'c1', path: '/x', change: 'moved', at: '14:02' };
    void badChange;
  });
});
