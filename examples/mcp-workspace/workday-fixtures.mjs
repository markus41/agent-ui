export const inboxMessages = /** @type {const} */ ([
  {
    id: 'wharf',
    sender: 'Mira Voss',
    subject: 'Wharf 3 handoff',
    time: '09:42',
    folder: 'Needs reply',
    body: 'Can you confirm whether the inspection kit will be at Wharf 3 before the 14:00 handoff? I can meet the crew at the east gate.',
    reply: 'The inspection kit will be at Wharf 3 by 13:45. Please meet the crew at the east gate.',
    recipient: 'mira',
  },
  {
    id: 'spares',
    sender: 'Rowan Bell',
    subject: 'Spare radio return',
    time: '09:18',
    folder: 'Needs reply',
    body: 'The spare radio is back at the dispatch desk. Who should I list as the new custodian?',
    reply: 'Please list the dispatch desk as the custodian for the spare radio.',
    recipient: 'rowan',
  },
  {
    id: 'tide',
    sender: 'Mira Voss',
    subject: 'Tide sheet for Friday',
    time: '08:56',
    folder: 'Filed',
    body: 'The revised tide sheet is in the dispatch binder. The noon checkpoint moved by twenty minutes.',
    reply: '',
    recipient: 'mira',
  },
  {
    id: 'locker',
    sender: 'Rowan Bell',
    subject: 'Locker inventory',
    time: '08:30',
    folder: 'Filed',
    body: 'All four lockers are stocked. The inventory sheet is clipped inside the door of locker 2.',
    reply: '',
    recipient: 'rowan',
  },
]);

export const workdaySources = {
  dispatch: { label: 'Dispatch Board', account: 'Harbor Operations', canEdit: true },
  intake: { label: 'Intake Queue', account: 'Receiving desk', canEdit: false },
  relay: { label: 'Shift Relay', account: 'Account unavailable', canEdit: false },
};

export const workdayOrders = /** @type {const} */ ([
  { source: 'dispatch', task: {
    id: 'ramp', title: 'Check the west ramp', status: 'inProgress', ownerId: 'casey', dueDate: '2026-12-09',
    checklist: [{ id: 'brief', label: 'Read the inspection brief', completed: true },
      { id: 'log', label: 'Record the ramp condition', completed: false }],
  } },
  { source: 'intake', task: {
    id: 'receipts', title: 'Match receiving receipts', status: 'notStarted', ownerId: 'jamie', dueDate: '2026-12-10',
  } },
  { source: 'relay', task: {
    id: 'badge', title: 'Confirm shift badge access', status: 'blocked',
  } },
]);

export const workdayOwners = [
  { id: 'casey', label: 'Casey Rivera' },
  { id: 'jamie', label: 'Jamie Chen' },
  { id: 'nia', label: 'Nia Okafor' },
];

export const workdayConnectionLabels = {
  'ready': 'Connected', 'blocked': 'Access denied', 'unavailable': 'Unavailable',
  'needs-your-consent': 'Permission needed',
};

export const workdayConnectors = /** @type {const} */ ([
  { id: 'board', source: 'Dispatch Board', account: 'Harbor Operations', state: 'ready',
    capability: 'Read work orders', reason: 'Read-only access to the Harbor queue.' },
  { id: 'calendar', source: 'Operations Calendar', account: 'Dispatch Room', state: 'needs-your-consent',
    capability: 'Read meeting times', reason: 'Calendar access is off. The work board stays available.',
    remedy: { action: 'allow-sample-calendar', label: 'Allow sample calendar access' } },
  { id: 'archive', source: 'Evidence Archive', account: 'Harbor Library', state: 'unavailable',
    capability: 'Read filing destinations', reason: 'The archive timed out. Keep unfiled evidence in the queue.',
    remedy: { action: 'show-unfiled-alternative', label: 'Show filing alternative' } },
  { id: 'finance', source: 'Finance Ledger', account: 'Review account', state: 'blocked',
    capability: 'Read purchase records', reason: 'The sample account has no Finance reader role.',
    remedy: { action: 'show-required-role', label: 'See required role' } },
]);

export const workdayDecisions = /** @type {const} */ ([
  { id: 'west-ramp', text: 'Run the west ramp inspection before dispatch.', status: 'agreed',
    at: '2026-12-07T16:00:00Z', decidedBy: 'Casey Rivera',
    source: { id: 'dock-0', label: 'West Dock transcript · 0:00' } },
  { id: 'handoff', text: 'Ask Casey to publish the inspection result before shift change.', status: 'proposed',
    at: '2026-12-07T16:00:02.840Z', decidedBy: 'Dispatch coordinator',
    source: { id: 'dock-1', label: 'West Dock transcript · 0:02' } },
  { id: 'east-only', text: 'Carry forward the east-gate-only inspection plan.', status: 'superseded',
    at: '2026-12-07T15:45:00Z', decidedBy: 'Dispatch coordinator', supersededBy: 'west-ramp',
    source: { id: 'initial-plan', label: 'Previous shift checklist' } },
]);

export const workdayStatusLabels = {
  notStarted: 'Not started', inProgress: 'In progress', blocked: 'Needs attention', completed: 'Completed',
};
