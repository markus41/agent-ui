import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { FactGridEntry, type FactGridItem } from './fact-grid.js';

type Props = z.infer<typeof FactGridEntry.props>;

describe('FactGrid json prop types', () => {
  it('accepts a literal shaped like FactGridItem where facts is expected', () => {
    const fact: FactGridItem = { id: 'plan', term: 'Plan', value: 'Pro', note: null };
    expectTypeOf(fact).toMatchTypeOf<Props['facts'][number]>();

    // @ts-expect-error -- a fact needs a string value, not a number.
    const badFact: FactGridItem = { id: 'seats', term: 'Seats', value: 12 };
    void badFact;
  });
});
