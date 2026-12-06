type Clock = string;
type Transition =
  | { status: 'Queued'; queuedAt: Clock }
  | { status: 'Started'; queuedAt: Clock; startedAt: Clock }
  | { status: 'Failed'; queuedAt: Clock; startedAt: Clock; finishedAt: Clock; exit: number }
  | { status: 'Stale'; queuedAt: Clock; startedAt: Clock; heartbeatAt: Clock }
  | { status: 'Unknown'; checkedAt: Clock };
type OutputLine = { text: string; failure?: boolean };
export type Run = { id: string; service: string; job: string; transition: Transition };

export const snapshot = '10:30:00';

export const runs: readonly Run[] = [
  { id: 'R-1048', service: 'Dispatch', job: 'Publish shift index', transition: { status: 'Failed', queuedAt: '10:23:02', startedAt: '10:24:10', finishedAt: '10:26:43', exit: 2 } },
  { id: 'R-1049', service: 'Inventory', job: 'Reconcile equipment', transition: { status: 'Started', queuedAt: '10:25:00', startedAt: '10:28:11' } },
  { id: 'R-1050', service: 'Forecast', job: 'Refresh tide schedule', transition: { status: 'Queued', queuedAt: '10:29:12' } },
  { id: 'R-1047', service: 'Routing', job: 'Sync checkpoint routes', transition: { status: 'Stale', queuedAt: '10:16:00', startedAt: '10:18:04', heartbeatAt: '10:20:01' } },
  { id: 'R-1046', service: 'Reporting', job: 'Render watch summary', transition: { status: 'Unknown', checkedAt: '10:29:55' } },
];

export const failedRunOutput: {
  runId: Run['id'];
  firstLine: number;
  initial: readonly OutputLine[];
  batches: readonly (readonly OutputLine[])[];
} = {
  runId: 'R-1048',
  firstLine: 221,
  initial: [
    { text: '10:26:39.118  $ shift-index publish --manifest ./fixtures/east-wharf.json' },
    { text: '10:26:39.432  Loaded 24 checkpoint entries from manifest.' },
    { text: '10:26:40.091  Validating shift handoff references…' },
    { text: '10:26:42.977  ERROR checkpoint wharf-3/east-gate references missing radio assignment (manifest path: ./fixtures/manifests/dispatch/night-shift/checkpoints/wharf-3/east-gate/radio-assignment.json)', failure: true },
    { text: '10:26:43.002  Validation stopped publication. Exit code 2.', failure: true },
    { text: '10:26:43.027  Upload skipped after validation failure.' },
    { text: '10:26:43.061  Waiting for collector to flush diagnostics.' },
  ],
  batches: [
    [
      { text: '10:26:43.127  Collector attached manifest-validation.txt.' },
      { text: '10:26:43.171  Collector preserved the rejected checkpoint payload.' },
      { text: '10:26:43.193  No index changes were published.' },
    ],
    [
      { text: '10:26:43.216  Collector recorded 1 validation error and 0 warnings.' },
      { text: '10:26:43.260  Collector closed the output range for R-1048.' },
    ],
  ],
};
