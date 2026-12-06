export const evidenceRuns = [
  {
    repository: 'harbor/dispatch-console', runId: 'overnight-evidence', title: 'Overnight Dispatch evidence review',
    intro: 'Compare the latest shift report with the accepted copy and cite the ramp inspection.',
    tool: { name: 'Read the accepted report', result: 'Two pages were found. Ramp inspection and Receiving summary.' },
    evidence: { label: 'West Dock report, accepted render-1', href: '../artifact-workbench/#rendered' },
    decision: {
      id: 'confirm-route-hold',
      question: 'Keep the west ramp on hold while the photo is checked?',
      options: [{ id: 'hold', label: 'Keep the hold' }, { id: 'refer', label: 'Refer to the duty lead' }],
    },
  },
  {
    repository: 'harbor/receiving-guide', runId: 'receiving-evidence', title: 'Receiving handoff review',
    intro: 'Read the receiving summary and point out which receipts still need a destination.',
    tool: { name: 'Read unfiled evidence', result: 'Two receipts need a Shift reports destination.' },
    evidence: { label: 'Dispatch filing queue', href: '../dispatch-filing/' },
    decision: {
      id: 'confirm-filing-review',
      question: 'Send the two unmatched receipts to a reviewer?',
      options: [{ id: 'hold', label: 'Keep both in the queue' }, { id: 'refer', label: 'Refer to the duty lead' }],
    },
  },
];

export function runEvidenceEvents(run) {
  const messageId = run.runId + '-reply';
  const toolCallId = run.runId + '-read';
  return [
    { type: 'RUN_STARTED', threadId: run.repository, runId: run.runId },
    { type: 'TEXT_MESSAGE_START', messageId, role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId, delta: run.intro },
    { type: 'TOOL_CALL_START', toolCallId, toolCallName: run.tool.name, parentMessageId: messageId },
    { type: 'TOOL_CALL_ARGS', toolCallId, delta: JSON.stringify({ source: run.evidence.label }) },
    { type: 'TOOL_CALL_END', toolCallId },
    { type: 'TOOL_CALL_RESULT', messageId: run.runId + '-result', toolCallId, content: run.tool.result, role: 'tool' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId, delta: ' The evidence is ready for a decision.' },
    { type: 'TEXT_MESSAGE_END', messageId },
    { type: 'CUSTOM', name: 'kit.decision-needed', value: { id: run.decision.id } },
  ];
}

export const runEvidenceViews = [
  {
    name: 'read_agent_run_evidence', resourceId: 'agent-run-evidence', title: 'Agent run evidence',
    component: 'FactGrid', input: 'none', sample: {},
    description: 'Read the sample tool result and the accepted source it cites.',
    answer() {
      const run = evidenceRuns[0];
      const facts = [
        { id: 'repo', term: 'Repository', value: run.repository },
        { id: 'tool', term: run.tool.name, value: run.tool.result },
        { id: 'evidence', term: 'Source evidence', value: run.evidence.label },
      ];
      return { text: facts.map(fact => fact.term + ': ' + fact.value).join('\n'), props: { label: run.title, facts } };
    },
  },
  {
    name: 'read_agent_run_decision_notice', resourceId: 'agent-run-decision-notice', title: 'Waiting run decision',
    component: 'DecisionCard', input: 'none', sample: {},
    description: 'Read the exact question awaiting a decision in the sample run.',
    answer() {
      const run = evidenceRuns[0];
      const statusCopy = 'Decision needed';
      return { text: [run.title, statusCopy, run.decision.question].join('\n'),
        props: { summary: run.title, statusCopy, question: run.decision.question, decision: 'pending', execution: 'idle' } };
    },
  },
];
