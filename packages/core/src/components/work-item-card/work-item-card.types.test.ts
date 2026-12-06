import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { WorkItemCardEntry, type WorkItemCardFact } from './work-item-card.js';

type Props = z.infer<typeof WorkItemCardEntry.props>;

describe('WorkItemCard json prop types', () => {
  it('keeps the public fact type aligned with the catalog schema', () => {
    const fact: WorkItemCardFact = { id: 'plan', label: 'Plan', value: 'Launch' };
    expectTypeOf<WorkItemCardFact>().toMatchTypeOf<Props['facts'][number]>();
    expectTypeOf<Props['facts'][number]>().toMatchTypeOf<WorkItemCardFact>();
    expectTypeOf(fact).toMatchTypeOf<Props['facts'][number]>();
  });
});
