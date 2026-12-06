import { WorkbookBuilderEntry, type WorkbookDesign } from '../../../packages/core/dist/components/workbook-builder/workbook-builder.js';
import { capacityFixture } from '../../../examples/mcp-workspace/artifact-views.mjs';

const sampleProps = WorkbookBuilderEntry.props.parse({
  state: 'ready',
  workbook: {
    title: 'Harbor operations workbook',
    subtitle: 'Shift capacity and receipts',
    output: 'table',
    sheets: [
      {
        name: 'Capacity', note: 'Sample counts in each shift.',
        table: { columns: ['Shift', 'Planned', 'Actual', 'Remaining'], rows: [
          [capacityFixture.shift, String(capacityFixture.planned), String(capacityFixture.actual), String(capacityFixture.accepted)],
          ['Evening', '30', '26', '4'],
        ] },
      },
      {
        name: 'Receipts', note: 'Count the remaining records to reconcile.',
        table: { columns: ['Area', 'Expected', 'Received', 'Remaining'], rows: [
          ['West Dock', '12', '10', '2'],
          ['North Gate', '8', '6', '2'],
        ] },
      },
    ],
  },
});

export const sampleWorkbook = sampleProps.workbook;

export type Cell = Readonly<{ sheet: number; row: number; column: number }>;

export function cellKey(cell: Cell): string {
  return String(cell.sheet) + '-' + String(cell.row) + '-' + String(cell.column);
}

export function cellLabel(book: WorkbookDesign, cell: Cell): string {
  const sheet = book.sheets[cell.sheet];
  const title = sheet?.table.columns[cell.column];
  return sheet && title ? sheet.name + ' · ' + String.fromCharCode(65 + cell.column) + (cell.row + 2) + ' · ' + title : 'Selected cell unavailable';
}

export function workbookCell(book: WorkbookDesign, cell: Cell): string {
  return book.sheets[cell.sheet]?.table.rows[cell.row]?.[cell.column] ?? '';
}

export function remainingFormula(book: WorkbookDesign, cell: Cell) {
  const row = book.sheets[cell.sheet]?.table.rows[cell.row];
  if (!row || cell.column !== 3 || !row[1]?.trim() || !row[2]?.trim()) return;
  const planned = Number(row[1]);
  const observed = Number(row[2]);
  if (!Number.isFinite(planned) || !Number.isFinite(observed)) return;
  const next = structuredClone(book);
  const target = next.sheets[cell.sheet]?.table.rows[cell.row];
  if (!target) return;
  target[cell.column] = String(planned - observed);
  const rowNumber = cell.row + 2;
  return { workbook: next, label: '=B' + rowNumber + '-C' + rowNumber };
}
