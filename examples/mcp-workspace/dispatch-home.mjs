export const reviewHost = 'Harbor review host';

export const connectionStates = {
  linked: {
    label: 'Linked · pairing required',
    detail: 'The workspace knows this sample host. Pair the sample session to read its review data.',
    capability: 'needs-your-consent',
    access: 'Awaiting pairing',
    remedy: 'Request sample pairing',
  },
  waiting: {
    label: 'Waiting for pairing',
    detail: 'The sample host is waiting for a response to the pairing request.',
    capability: 'checking',
    access: 'Awaiting reply',
  },
  denied: {
    label: 'Permission denied',
    detail: 'The host declined access to review results. You can request pairing again.',
    capability: 'blocked',
    access: 'Not granted',
    remedy: 'Request pairing again',
  },
  expired: {
    label: 'Session expired',
    detail: 'The sample session ended. Renew it to resume reading review results.',
    capability: 'unavailable',
    access: 'Expired',
    remedy: 'Renew sample session',
  },
  healthy: {
    label: 'Connected',
    detail: 'Read-only access to review results and available commands is ready.',
    capability: 'ready',
    access: 'Read only',
  },
};

/** @param {keyof typeof connectionStates} state */
export function connectionSnapshot(state) {
  const current = connectionStates[state];
  return {
    fields: [
      { id: 'host', path: 'Host', value: reviewHost },
      { id: 'connection', path: 'Status', value: current.label },
      { id: 'access', path: 'Access', value: current.access },
    ],
    items: [
      {
        id: 'results', name: 'Read review results', status: current.capability, reason: current.detail,
        ...('remedy' in current ? { remedy: { action: 'pair', label: current.remedy } } : {}),
      },
      {
        id: 'commands', name: 'Read private tool details', status: current.capability,
        reason: current.capability === 'ready' ? 'The sample host can read its permitted tool data.' : 'Available after pairing.',
        ...('remedy' in current ? { remedy: { action: 'pair', label: 'Pair for commands' } } : {}),
      },
    ],
  };
}

export const notificationSources = [
  { id: 'review', name: 'Dispatch review agent', label: 'Review activity' },
  { id: 'host', name: reviewHost, label: 'Host connection' },
];

/** @typedef {{ id:string, source:'review'|'host', title:string, detail:string, tone:'info'|'success'|'warning', elapsed:string, target:'activity'|'evidence'|'connection' }} DispatchNotice */
/** @type {DispatchNotice[]} */
export const initialNotices = [
  { id: 'scope', source: 'review', title: 'Two checks need evidence', detail: 'Capture compact alignment and the night-watch handoff.', tone: 'warning', elapsed: '4 min ago', target: 'evidence' },
  { id: 'assigned', source: 'review', title: 'Dispatch review assigned', detail: 'The agent is checking the route board and departure detail.', tone: 'info', elapsed: '9 min ago', target: 'activity' },
  { id: 'host-linked', source: 'host', title: 'Review host linked', detail: 'Pair a sample session to read review data.', tone: 'info', elapsed: '12 min ago', target: 'connection' },
];

/** @type {DispatchNotice} */
export const completionNotice = {
  id: 'review-completed', source: 'review', title: 'Dispatch review completed',
  detail: 'The run returned two verified checks and two that need evidence.',
  tone: 'success', elapsed: 'Just now', target: 'activity',
};
