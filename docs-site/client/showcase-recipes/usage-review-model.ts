import { usageReadings } from '../../../examples/mcp-workspace/usage-review.mjs';

export type UsageKind = 'Observed' | 'Estimated';
export type UsageReading = {
  id: string;
  kind: UsageKind;
  date: string;
  runs: number;
  note: string;
};
export type UsageRow = UsageReading & { archived: boolean };
export type UsageFilter = 'all' | 'observed' | 'estimated' | 'archived';
export type Operation = 'archive' | 'delete';
export type Format = 'csv' | 'txt';

export const filters: readonly { id: UsageFilter; label: string }[] = [
  { id: 'all', label: 'All active' },
  { id: 'observed', label: 'Observed' },
  { id: 'estimated', label: 'Estimated' },
  { id: 'archived', label: 'Archive' },
];

export const readings: readonly UsageReading[] = usageReadings;

export function visibleUsage(rows: readonly UsageRow[], filter: UsageFilter) {
  if (filter === 'archived') return rows.filter(row => row.archived);
  return rows.filter(row => !row.archived && (filter === 'all' || row.kind.toLowerCase() === filter));
}

export function labelFor(row: UsageReading) {
  return row.date + ' · ' + row.kind;
}

export function queueState(row: UsageRow) {
  return row.archived ? 'Archived' : 'In review';
}

export function applyBatch(rows: readonly UsageRow[], operation: Operation, selected: ReadonlySet<string>): UsageRow[] {
  if (operation === 'delete') return rows.filter(row => !selected.has(row.id));
  return rows.map(row => selected.has(row.id) ? { ...row, archived: true } : row);
}

export type ExportScope = Readonly<{ rows: readonly UsageRow[]; filter: UsageFilter; selected: boolean }>;

export function exportScopeLabel(scope: ExportScope) {
  const filter = filters.find(option => option.id === scope.filter)?.label;
  const noun = scope.rows.length === 1 ? 'record' : 'records';
  return filter + ' · ' + scope.rows.length + (scope.selected ? ' selected ' : ' visible ') + noun;
}

export function exportText(scope: ExportScope, format: Format) {
  const label = exportScopeLabel(scope);
  const lines = scope.rows.map(row => [row.id, row.date, row.kind, String(row.runs), queueState(row), row.note]);
  if (format === 'txt') return [
    label,
    ...scope.rows.map(row => [labelFor(row), row.runs + ' runs', queueState(row), row.note].join(' · ')),
  ].join('\n');
  const fields = [['Scope', 'ID', 'UTC date', 'Reading', 'Runs', 'Queue state', 'Evidence'],
    ...lines.map(line => [label, ...line])];
  return fields.map(row => row.map(cell => '"' + cell.replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n';
}
