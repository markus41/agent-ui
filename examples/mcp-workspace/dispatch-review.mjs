import { harborEvidence } from './reviews.mjs';

export const routeReview = {
  task: 'Review the overnight dispatch handoff',
  revision: harborEvidence.revision,
  source: harborEvidence.source,
  actor: 'Dispatch review agent',
};

export const routeChecks = [
  { id: 'hold', state: 'verified', title: 'Hold reason is visible', detail: 'West Dock names the tide advisory beside the on-hold status.', evidence: 'route-board-after.png', alt: 'Route board showing the tide advisory beside West Dock' },
  { id: 'departure', state: 'verified', title: 'Next check is visible', detail: 'Departure detail places the 08:45 check beside the advisory.', evidence: 'departure-detail-after.png', alt: 'Departure details showing the advisory and next check time' },
  { id: 'compact', state: 'check', title: 'Compact alignment needs a new capture', detail: 'The current compact capture is from an earlier revision. Compare a matching phone capture before approval.', evidence: null, alt: '' },
  { id: 'handoff', state: 'check', title: 'Night-watch handoff was outside scope', detail: 'The handoff has no matching capture for this revision.', evidence: null, alt: '' },
];

export const routeCompletion = {
  id: 'complete', title: 'Completed · review returned', at: '09:48', actor: routeReview.actor, tone: 'success',
  detail: 'Two desktop checks verified. Two checks still need evidence.',
};

export const routeActivity = [
  { id: 'delivery', title: 'Delivered · review assigned', at: '09:29', actor: 'Mina Cole', detail: 'Review the route board and departure detail.' },
  { id: 'start', title: 'Started · opened source revision', at: '09:30', actor: routeReview.actor, detail: harborEvidence.revision },
  { id: 'progress-board', title: 'Progress · checked route board', at: '09:36', actor: routeReview.actor, detail: routeChecks[0].detail },
  { id: 'progress-departure', title: 'Progress · checked departure detail', at: '09:42', actor: routeReview.actor, detail: routeChecks[1].detail },
  { id: 'progress-scope', title: 'Progress · recorded scope gaps', at: '09:45', actor: routeReview.actor, detail: 'Compact alignment and night-watch handoff need another review.' },
];

export function routeSummary() {
  return [routeReview.task, `${routeReview.source} @ ${routeReview.revision}`,
    ...routeChecks.map(check => `${check.state === 'verified' ? 'Verified' : 'Needs evidence'} — ${check.title}. ${check.detail}`),
  ].join('\n');
}
