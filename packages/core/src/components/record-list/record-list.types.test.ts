import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { RecordListEntry, type RecordListItem } from './record-list.js';

type Props = z.infer<typeof RecordListEntry.props>;

describe('RecordList json prop types', () => {
  it('accepts a literal shaped like RecordListItem where records is expected', () => {
    const record: RecordListItem = { id: 'r1', title: 'Quarterly review', meta: 'From Ada', kind: 'Email', tone: 'info' };
    expectTypeOf(record).toMatchTypeOf<Props['records'][number]>();

    // @ts-expect-error -- tone must be one of the record tones.
    const badRecord: RecordListItem = { id: 'r1', title: 'Quarterly review', tone: 'loud' };
    void badRecord;
  });
});
