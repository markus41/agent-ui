export const recordFilters = ['All', 'East wharf', 'North yard'] as const;
type Area = (typeof recordFilters)[1 | 2];
export const recordStates = ['Monitoring', 'Investigating', 'Cleared', 'Archived'] as const;
export type RecordState = (typeof recordStates)[number];
type CurrentReading = { kind: 'current'; date: string; value: number };
type Reading =
  | CurrentReading
  | { kind: 'stale'; date: string; value: number }
  | { kind: 'missing'; date: string };
export type RecordEntry = {
  id: string;
  name: string;
  area: Area;
  state: RecordState;
  note: string;
  authorizesClearance: boolean;
  history: readonly [CurrentReading, CurrentReading, Reading];
};

export const initialRecords: readonly RecordEntry[] = [
  {
    id: 'EQ-023', name: 'Wharf 3 pump float', area: 'East wharf', state: 'Monitoring',
    note: 'Inspect float adjustment at the next shift change.', authorizesClearance: false,
    history: [
      { kind: 'current', date: 'Dec 2', value: 5 },
      { kind: 'current', date: 'Dec 3', value: 2 },
      { kind: 'current', date: 'Dec 4', value: -4 },
    ],
  },
  {
    id: 'EQ-018', name: 'East gate sensor', area: 'East wharf', state: 'Investigating',
    note: 'The Dec 4 reading is still outstanding.', authorizesClearance: true,
    history: [
      { kind: 'current', date: 'Dec 2', value: -2 },
      { kind: 'current', date: 'Dec 3', value: 1 },
      { kind: 'missing', date: 'Dec 4' },
    ],
  },
  {
    id: 'EQ-031', name: 'North rail scale', area: 'North yard', state: 'Monitoring',
    note: 'Use the last confirmed calibration until the next reading.', authorizesClearance: true,
    history: [
      { kind: 'current', date: 'Dec 1', value: 1 },
      { kind: 'current', date: 'Dec 2', value: 3 },
      { kind: 'stale', date: 'Dec 3', value: 4 },
    ],
  },
  {
    id: 'EQ-042', name: 'Yard charge meter', area: 'North yard', state: 'Cleared',
    note: 'Calibration signed off during the morning handoff.', authorizesClearance: true,
    history: [
      { kind: 'current', date: 'Dec 2', value: 2 },
      { kind: 'current', date: 'Dec 3', value: -1 },
      { kind: 'current', date: 'Dec 4', value: 0 },
    ],
  },
];

export type RecordChanges = Partial<Pick<RecordEntry, 'state' | 'note'>>;
export type SaveResult = { kind: 'saved' } | { kind: 'rejected'; reason: string };

export function decideSave(record: RecordEntry, changes: RecordChanges): SaveResult {
  if (changes.state === 'Cleared' && !record.authorizesClearance) {
    return { kind: 'rejected', reason: 'The fixture host requires a signed inspection for clearance. Choose Investigating or keep Monitoring.' };
  }
  return { kind: 'saved' };
}
