import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { PageHeaderEntry, type PageHeaderBadge, type PageHeaderMetaFact } from './page-header.js';

type Props = z.infer<typeof PageHeaderEntry.props>;

describe('PageHeader json prop types', () => {
  it('accepts a literal shaped like PageHeaderBadge where badges is expected', () => {
    const badge: PageHeaderBadge = 'Beta';
    expectTypeOf(badge).toMatchTypeOf<NonNullable<Props['badges']>[number]>();

    // @ts-expect-error -- a badge is a string, not an object.
    const badBadge: PageHeaderBadge = { label: 'Beta' };
    void badBadge;
  });

  it('accepts a literal shaped like PageHeaderMetaFact where meta is expected', () => {
    const fact: PageHeaderMetaFact = { label: 'Branch', value: 'main' };
    expectTypeOf(fact).toMatchTypeOf<NonNullable<Props['meta']>[number]>();

    // @ts-expect-error -- a meta fact needs a value.
    const badFact: PageHeaderMetaFact = { label: 'Branch' };
    void badFact;
  });
});
