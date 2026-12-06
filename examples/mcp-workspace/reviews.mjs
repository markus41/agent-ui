export const teams = {
  operations: { label: 'Operations', count: 12 },
  finance: { label: 'Finance', count: 4 },
  research: { label: 'Research', count: 27 },
};

// This example models the next packet due for each team in a fictional workspace.
export const reviews = {
  'cedar-guide': {
    team: 'operations',
    title: 'Cedar onboarding guide',
    due: '2026-12-07',
    reviewer: 'Mina Cole',
    checks: ['Verify support contacts', 'Check the escalation table', 'Confirm document accessibility'],
    completed: 1,
    activity: 'Flagged two escalation routes for a second look.',
    references: ['Cedar escalation matrix', 'Onboarding accessibility checklist'],
    brief: 'Check that the escalation routes match the current service hours. Keep the backup contact in the quick reference so a new coordinator can find it without opening the directory.',
  },
  'harbor-forecast': {
    team: 'finance',
    title: 'Harbor renewal forecast',
    due: '2026-12-08',
    reviewer: 'Dev Shah',
    checks: ['Reconcile contract dates', 'Check renewal assumptions', 'Review contingency totals'],
    completed: 2,
    activity: 'Reconciled the renewal dates with the contract register.',
    references: ['Harbor contract register', 'Renewal assumptions worksheet'],
    brief: 'Compare the contingency total with the renewal assumptions. Flag any amount that depends on an unconfirmed renewal date.',
  },
  'linden-brief': {
    team: 'research',
    title: 'Linden interview brief',
    due: '2026-12-09',
    reviewer: 'Inez Park',
    checks: ['Review interview goals', 'Check the question order', 'Verify the recording notice'],
    completed: 0,
    activity: 'Added the revised participant prompt to the review packet.',
    references: ['Linden study protocol', 'Interview facilitator guide'],
    brief: 'Read the interview goals against the study protocol. Identify prompts that suggest an answer or duplicate a question earlier in the session.',
  },
};

export function queueContent(team) {
  const { label, count } = teams[team];
  return {
    text: `${label} has ${count} documents awaiting review. Available teams: ${Object.values(teams)
      .map(({ label, count }) => `${label} (${count})`).join(', ')}. Call show_review_queue with a team to select it.`,
    props: {
      layout: 'narrow',
      team,
      teamLabel: label,
      count,
      teams: Object.entries(teams).map(([value, { label }]) => ({ value, label })),
    },
  };
}

export const harborEvidence = {
  request: 'HARBOR-DR-014',
  source: 'harbor/dispatch-console',
  baseRevision: '7c21b89e146c9c60c6a74df835f8c1207e8d1162',
  revision: 'bc3015dfe0190175f9b13f1a2bae558e97c29084',
  previousRevision: '2fa4709ed2775464b45f483ba7b81f3259f02e51',
  title: 'Harbor dispatch proposal',
  question: 'Which route board and departure detail changes belong in the proposal?',
  verdict: '2 of 4 desktop checks verified',
  boundary: 'Compact alignment and the night-watch handoff still need matching captures.',
  before: 'held: Review',
  after: 'held: On hold · Tide advisory',
};
