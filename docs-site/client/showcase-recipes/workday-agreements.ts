import { workdayDecisions } from '../../../examples/mcp-workspace/workday-fixtures.mjs';
import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/decision-log/decision-log.js';
import '../../../packages/core/dist/components/task-list/task-list.js';
import type { DecisionEntry } from '../../../packages/core/dist/components/decision-log/decision-log.js';
import type { AgentTask } from '../../../packages/core/dist/components/task-list/task-list.js';
import { westDockCues } from '../../../examples/mcp-workspace/discovery-capture.mjs';
import { eventText } from './workspace-browser.ts';

const sources = new Map<string, { title: string; quote: string }>([
  ['initial-plan', { title: 'Shift checklist · previous plan', quote: 'The shift checklist covered the east gate only.' }],
  ...westDockCues.map((cue, index) => [
    'dock-' + index,
    { title: 'West Dock transcript · ' + (index === 0 ? '0:00' : '0:02'), quote: cue.text },
  ] as const),
]);

const decisions: readonly DecisionEntry[] = workdayDecisions;

const followUps: readonly AgentTask[] = [
  { id: 'share', title: 'Share the inspection result', assignee: 'Casey Rivera', status: 'pending',
    description: 'Awaiting Casey’s confirmation. The agreement to inspect the ramp is already recorded.' },
];

function mount(root: HTMLElement) {
  let active = '';
  let invoker: HTMLElement | undefined;

  function open(event: Event) {
    const id = eventText(event, 'sourceId');
    const source = decisions.find(item => item.id === eventText(event, 'decisionId') && item.source?.id === id)?.source;
    if (!source || !(event.target instanceof HTMLElement)) return;
    invoker = Array.from(event.target.shadowRoot?.querySelectorAll<HTMLButtonElement>('[part="source"]') ?? [])
      .find(button => button.textContent === source.label);
    active = id;
    paint();
    root.querySelector<HTMLElement>('#workday-source-title')?.focus();
  }

  function close() {
    active = '';
    paint();
    invoker?.focus();
  }

  function paint() {
    const source = sources.get(active);
    render(html`
      <aui-decision-log label="Decisions on the West Dock shift" .decisions=${decisions} time-zone="UTC" newest-first
        @aui-decision-log-source-open-requested=${open}></aui-decision-log>
      ${source ? html`<section class="workday-source" aria-labelledby="workday-source-title">
        <h2 id="workday-source-title" tabindex="-1">${source.title}</h2>
        <blockquote>${source.quote}</blockquote>
        <div class="workday-actions">
          ${active.startsWith('dock-') ? html`<a href="../discovery-meetings/?meeting=west-dock-review">Open full transcript and recording</a>` : nothing}
          <button type="button" @click=${close}>Return to agreement</button>
        </div>
      </section>` : nothing}
      <section class="workday-followups" aria-labelledby="workday-followups-title">
        <h2 id="workday-followups-title">Proposed follow-ups</h2>
        <aui-task-list label="Unconfirmed follow-ups" .tasks=${followUps}></aui-task-list>
      </section>`, root);
  }

  paint();
}

const root = document.getElementById('dispatch-agreements');
if (root) mount(root);
