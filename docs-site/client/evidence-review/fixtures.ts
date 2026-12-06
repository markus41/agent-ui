import type { Capture, EvidenceReference, Pair } from './evidence.ts';

import { harborEvidence } from '../../../examples/mcp-workspace/reviews.mjs';

export const { source, baseRevision, revision: proposedRevision, previousRevision } = harborEvidence;

function capture(frame: 'route-board' | 'departure-detail', side: 'before' | 'after', caption: string): Capture {
  const before = side === 'before';
  return {
    id: `${frame}/${side}`,
    source,
    revision: before ? baseRevision : proposedRevision,
    frame,
    settings: 'Chromium · desktop · light · DPR 1',
    width: 800,
    height: 500,
    file: `${frame}-${side}.png`,
    capturedAt: before ? '2026-12-03T09:20:00Z' : '2026-12-03T09:24:00Z',
    freshness: before ? 'Archived fixture' : 'Current fixture',
    caption,
  };
}

const board = {
  id: 'route-board',
  title: 'Route board',
  before: capture('route-board', 'before', 'All three departures show a generic status and the reason for the hold is hidden.'),
  after: capture('route-board', 'after', 'Held departures show their reason in the queue. Clear departures are still marked ready.'),
  observation: 'Before, West Dock showed “Review”. After, it shows “On hold” and names the tide advisory in the same row.',
} satisfies Pair;
const detail = {
  id: 'departure-detail',
  title: 'Departure detail',
  before: capture('departure-detail', 'before', 'The hold is buried in the dispatch notes below the route summary.'),
  after: capture('departure-detail', 'after', 'The tide advisory and next check appear directly under the route title.'),
  observation: 'The departure detail moves the tide advisory above vessel information and adds the 08:45 check time.',
} satisfies Pair;
const mismatch = {
  id: 'different-viewport',
  title: 'Different viewport',
  before: board.before,
  after: {
    ...board.after,
    id: 'route-board/compact',
    width: 560,
    height: 500,
    file: 'route-board-compact.png',
    settings: 'Chromium · compact · light · DPR 1',
    freshness: 'Stale fixture',
    revision: previousRevision,
    capturedAt: '2026-12-02T14:10:00Z',
    caption: 'The compact viewport hides the note column, and this older proposal has no summary note.',
  },
  observation: 'The compact viewport hides the note column. Recapture at 800 × 500 before comparing alignment.',
} satisfies Pair;
const missing = {
  id: 'missing-frame',
  title: 'Missing frame',
  before: detail.before,
  after: null,
  observation: 'The departure summary was present in the baseline. The night-watch handoff has no after frame. Ask for a fresh capture before making a visual judgment.',
} satisfies Pair;

export const pairs = [board, detail, mismatch, missing];

export const findings = [
  { id: 'hold-in-queue', title: 'Hold reason in the queue', label: 'Pass', tone: 'success', note: 'The queue names the tide advisory on West Dock.', reference: { pair: board, capture: board.after, region: 'West Dock row' } },
  { id: 'check-time', title: 'Next check in the departure detail', label: 'Pass', tone: 'success', note: 'The warning includes the 08:45 check time.', reference: { pair: detail, capture: detail.after, region: 'Tide advisory below the route title' } },
  { id: 'compact-alignment', title: 'Compact alignment still needs review', label: 'Needs capture', tone: 'warning', note: 'The archived compact capture used a different viewport.', reference: { pair: mismatch, capture: mismatch.after, region: 'Compact route board' } },
  { id: 'handoff', title: 'Night-watch handoff is unverified', label: 'Missing', tone: 'neutral', note: 'The after frame is absent from this evidence set.', reference: { pair: missing, capture: null, region: 'Night-watch handoff' } },
] satisfies { id: string; title: string; label: string; tone: string; note: string; reference: EvidenceReference }[];
