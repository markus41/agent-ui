import { defineRecipe } from '../define.js';

const turns = [
  { id: 'question-1', kind: 'question', title: 'Summarize the selected project files' },
  { id: 'answer-1', kind: 'answer', title: 'Reviewing the selected sources' },
];

/** The current desktop supports stop/retry, not generic checkpoint resume. */
export const recipe = defineRecipe({
  name: 'run-with-host-controls',
  title: 'Run with host controls',
  summary: 'Only offer operations the host supports, and distinguish a request from acknowledgment or completion.',
  group: 'agent',
  category: 'tool-runs',
  uses: ['aui-conversation-map'],
  variants: [
    {
      name: 'default',
      html: '<aui-conversation-map id="root"></aui-conversation-map>',
      data: { root: { label: 'Project summary', turns, state: 'ready', runActions: [
        { action: 'cancel', runId: 'run-summary', requestId: 'stop-1', phase: 'idle' },
      ] } },
    },
    {
      name: 'retry-after-refusal',
      html: '<aui-conversation-map id="root"></aui-conversation-map>',
      data: { root: { label: 'Project summary', turns, state: 'ready', runActions: [
        { action: 'retry', runId: 'run-summary', requestId: 'retry-2', phase: 'idle' },
      ] } },
    },
    {
      name: 'disconnected-outcome-unknown',
      html: '<aui-conversation-map id="root"></aui-conversation-map>',
      data: { root: { label: 'Project summary', turns, state: 'offline', runActions: [
        { action: 'cancel', runId: 'run-summary', requestId: 'stop-1', phase: 'unknown' },
      ] } },
    },
  ],
  states: ['ready', 'offline'],
  whenToUse: [
    'Bind cancel to an existing cancellation seam and retry to a new attempt retaining the intended user context.',
    'A local click is only pending. Echo the same request id with the host phase and supply a new id for any subsequent attempt.',
    'Offer resume only if a real runtime supplies checkpoint continuation. Offer branch only when the host can preserve original ancestry and exclude external-action replay.',
    'On reconnect, reconcile outcome unknown before offering another request; a reopened transcript is not a resumed run.',
  ],
});
