import { baseRevision, previousRevision, proposedRevision, source } from './fixtures.ts';
import { harborEvidence } from '../../../examples/mcp-workspace/reviews.mjs';

export const hunks = [
  {
    id: 'hold-label', title: 'Name the hold in the queue', file: 'route-board.yml',
    before: harborEvidence.before, after: harborEvidence.after, scope: 'Route board',
    effect: 'Route board · changes the status label and adds the hold reason.',
  },
  {
    id: 'next-check', title: 'Show the next check time', file: 'departure-detail.yml',
    before: 'checkTime: notes', after: 'checkTime: below-route-title', scope: 'Departure detail',
    effect: 'Departure detail · adds the check time beneath the route title.',
  },
];

export const rubric = [
  { criterion: 'Hold reason in the queue', result: '1 / 1', observed: 'The matched route-board captures show the hold label and its reason.' },
  { criterion: 'Next check visible', result: '1 / 1', observed: 'The matched departure-detail captures show the 08:45 check.' },
  { criterion: 'Compact alignment', result: '0 / 1', observed: 'Recapture at the same dimensions and settings.' },
  { criterion: 'Night-watch handoff', result: '0 / 1', observed: 'The after capture is missing.' },
];

export const proposal = {
  id: harborEvidence.request,
  source,
  baseRevision,
  revision: proposedRevision,
  simulatedAt: '2026-12-03T09:30:00Z',
  expiresAt: '2026-12-03T10:00:00Z',
};

export const revisionHistory = [
  { revision: proposal.revision, title: 'Current proposal', at: '2026-12-03T09:24:00Z', detail: 'Displays the hold reason and next check.' },
  { revision: baseRevision, title: 'Baseline', at: '2026-12-03T09:20:00Z', detail: 'Shows generic status labels.' },
  { revision: previousRevision, title: 'Superseded proposal', at: '2026-12-02T14:10:00Z', detail: 'Removed all dispatch notes.' },
];

export type HunkChoice = 'keep' | 'discard';
export type Selections = ReadonlyMap<string, HunkChoice>;
export type Decision = 'approved' | 'declined';
export type Receipt = {
  requestId: string;
  source: string;
  baseRevision: string;
  revision: string;
  decision: Decision;
  execution: 'not-run';
  recordedAt: string;
  expiresAt: string;
  hunkIds: string[];
};

export function keptHunks(selections: Selections) {
  return hunks.filter(hunk => selections.get(hunk.id) === 'keep');
}

export function pendingCount(selections: Selections) {
  return hunks.filter(hunk => !selections.has(hunk.id)).length;
}

export function blockReason({
  revision, selections, receipt, now = proposal.simulatedAt,
}: {
  revision: string; selections: Selections; receipt: Receipt | undefined; now?: string;
}) {
  if (revision !== proposal.revision) return 'This revision was replaced. Open the current proposal to decide.';
  if (receipt) return 'A decision is already recorded for this request.';
  if (now >= proposal.expiresAt) return 'This request expired. Reopen the review with a current request.';
  if (pendingCount(selections)) return 'Choose Keep or Discard for each change.';
  if (keptHunks(selections).length === 0) return 'Keep at least one change to approve.';
  return '';
}

export function simulateDecision({
  revision, selections, receipt, decision, now = proposal.simulatedAt,
}: {
  revision: string; selections: Selections; receipt: Receipt | undefined; decision: Decision; now?: string;
}): Receipt | undefined {
  if (revision !== proposal.revision || receipt || now >= proposal.expiresAt) return;
  if (decision === 'approved' && blockReason({ revision, selections, receipt, now })) return;
  return {
    requestId: proposal.id,
    source: proposal.source,
    baseRevision: proposal.baseRevision,
    revision,
    decision,
    execution: 'not-run',
    recordedAt: now,
    expiresAt: proposal.expiresAt,
    hunkIds: decision === 'approved' ? keptHunks(selections).map(hunk => hunk.id) : [],
  };
}
