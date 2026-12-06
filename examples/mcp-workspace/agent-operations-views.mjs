export const agentRun = {
  title: 'Overnight Dispatch evidence review',
  repository: 'harbor/dispatch-console',
  channel: 'Dispatch / overnight-review',
  sampleTime: '2026-12-09T18:00:00Z',
  leaseUntil: '2026-12-09T18:30:00Z',
  owner: { id: 'casey', name: 'Casey Rivera', role: 'Current reviewer' },
  previous: { id: 'morgan', name: 'Morgan Ellis', role: 'Previous reviewer' },
  receiver: { id: 'dev', name: 'Dev Shah', role: 'Handoff reviewer' },
  recovery: { id: 'nia', name: 'Nia Okafor', role: 'On-call reviewer' },
};

export const boardEntries = [
  { id: 'ramp-photo', kind: 'update', title: 'Ramp photo ready for review', at: '2026-12-09T17:58:00Z',
    author: 'Morgan Ellis', summary: 'The latest photo is in the accepted report.',
    detail: 'Use the ramp inspection page in the accepted West Dock report. The earlier draft did not include the final photo.',
    link: '../artifact-workbench/#rendered', linkLabel: 'Inspect the accepted report' },
  { id: 'overnight-route', kind: 'decision', title: 'Keep the route on hold?', at: '2026-12-09T17:54:00Z',
    author: 'Casey Rivera', summary: 'A decision is waiting on the west ramp check.',
    detail: 'The waiting run needs a decision before it can hand off the route. Review the evidence and answer the matching request in the decision inbox.',
    link: '../decision-inbox/', linkLabel: 'Open the decision inbox' },
  { id: 'dispatch-file', kind: 'update', title: 'Match the overnight receipts', at: '2026-12-09T17:42:00Z',
    author: 'Nia Okafor', summary: 'Two receipts still need a Shift reports destination.',
    detail: 'The filing example shows which receipts have destinations and how to resolve an existing name.',
    link: '../dispatch-filing/', linkLabel: 'Open the filing queue' },
];

export const nextBoardEntry = {
  id: 'photo-verified', kind: 'update', title: 'Photo revision confirmed', at: '2026-12-09T18:02:00Z',
  author: 'Dev Shah', summary: 'The report still points to the accepted photo.',
  detail: 'Dev verified that the report kept the accepted photo after a new render failed. The latest update does not replace an open task.',
  link: '../artifact-workbench/#rendered', linkLabel: 'Verify the report revision',
};

export const agentOperationsViews = [
  {
    name: 'read_agent_run_lease', resourceId: 'agent-run-lease', title: 'Agent run ownership and lease',
    component: 'StatePanel', input: 'none', sample: {},
    description: 'Read the active run owner, previous owner, and lease expiry.',
    answer() {
      const fields = [
        { id: 'run', path: 'Run', value: agentRun.title },
        { id: 'owner', path: 'Active owner', value: agentRun.owner.name },
        { id: 'previous', path: 'Previous owner', value: agentRun.previous.name },
        { id: 'expiry', path: 'Expires at', value: '18:30 UTC' },
        { id: 'revision', path: 'Lease revision', value: '1' },
      ];
      return { text: fields.map(item => item.path + ': ' + item.value).join('\n'), props: { label: 'Run lease', fields, changes: [], conflict: '' } };
    },
  },
  {
    name: 'read_agent_run_board', resourceId: 'agent-run-board', title: 'Overnight Dispatch Board feed',
    component: 'RecordList', input: 'none', sample: {},
    description: 'Read the latest updates and pending decision for the sample run.',
    answer() {
      const records = boardEntries.map(item => ({
        id: item.id, title: item.title, meta: item.author,
        kind: item.kind === 'decision' ? 'Decision' : 'Update', note: item.summary,
      }));
      return {
        text: [agentRun.channel, ...records.map(item => item.kind + ': ' + item.title + ' · ' + item.meta + '. ' + item.note)].join('\n'),
        props: { label: agentRun.channel, records },
      };
    },
  },
];
