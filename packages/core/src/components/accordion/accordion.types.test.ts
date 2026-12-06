import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { AccordionEntry, type AccordionItem } from './accordion.js';

type Props = z.infer<typeof AccordionEntry.props>;

describe('Accordion json prop types', () => {
  it('accepts a literal shaped like AccordionItem where items is expected', () => {
    const item: AccordionItem = { id: 'billing', heading: 'Billing', detail: 'Invoices and receipts.' };
    expectTypeOf(item).toMatchTypeOf<NonNullable<Props['items']>[number]>();

    // @ts-expect-error -- an item needs a heading.
    const badItem: AccordionItem = { id: 'billing' };
    void badItem;
  });
});
