import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { InspectionSummaryEntry, type CountItem, type WorksheetItem } from './inspection-summary.js';

type Props = z.infer<typeof InspectionSummaryEntry.props>;

describe('InspectionSummary json prop types', () => {
  it('accepts a literal shaped like CountItem where counts is expected', () => {
    const count: CountItem = { id: 'rows', label: 'Rows', value: null };
    expectTypeOf(count).toMatchTypeOf<NonNullable<Props['counts']>[number]>();

    // @ts-expect-error -- a count value must be a number or null, not a string.
    const badCount: CountItem = { id: 'rows', label: 'Rows', value: '12' };
    void badCount;
  });

  it('accepts a literal shaped like WorksheetItem where worksheets is expected', () => {
    const worksheet: WorksheetItem = {
      name: 'Summary',
      position: 0,
      visibility: 'visible',
      totalRows: 20,
      headers: ['A'],
      sampleRows: [['1']],
    };
    expectTypeOf(worksheet).toMatchTypeOf<NonNullable<Props['worksheets']>[number]>();

    // @ts-expect-error -- visibility must be one of the closed vocabulary values.
    const badWorksheet: WorksheetItem = { name: 'Summary', position: 0, visibility: 'invisible' };
    void badWorksheet;
  });
});
