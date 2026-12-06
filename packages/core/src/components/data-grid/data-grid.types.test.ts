import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { DataGridEntry, type DataGridColumn, type DataGridRow } from './data-grid.js';

type Props = z.infer<typeof DataGridEntry.props>;

describe('DataGrid json prop types', () => {
  it('accepts a literal shaped like DataGridColumn where columns is expected', () => {
    const column: DataGridColumn = { key: 'status', label: 'Status', kind: 'badge', sortable: false };
    expectTypeOf(column).toMatchTypeOf<Props['columns'][number]>();

    // @ts-expect-error -- a column needs a string key, not a number.
    const badColumn: DataGridColumn = { key: 1, label: 'Status' };
    void badColumn;
  });

  it('accepts a literal shaped like DataGridRow where rows is expected', () => {
    const row: DataGridRow = { status: { value: 'Open', tone: 'success' }, owner: 'Ada' };
    expectTypeOf(row).toMatchTypeOf<Props['rows'][number]>();

    // @ts-expect-error -- a cell must be a string, number, boolean, null, or a { value, tone } object.
    const badRow: DataGridRow = { status: [] };
    void badRow;
  });
});
