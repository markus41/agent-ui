import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { SourceChipsEntry, type SourceRef } from './source-chips.js';

type Props = z.infer<typeof SourceChipsEntry.props>;

describe('SourceChips json prop types', () => {
  it('accepts a literal shaped like SourceRef where sources is expected', () => {
    const source: SourceRef = { id: 'doc-1', label: 'brief.pdf', kind: 'file', url: '/files/brief.pdf', note: 'Shared drive' };
    expectTypeOf(source).toMatchTypeOf<Props['sources'][number]>();

    // @ts-expect-error -- a source needs a kind.
    const badSource: SourceRef = { id: 'doc-1', label: 'brief.pdf' };
    void badSource;
  });
});
