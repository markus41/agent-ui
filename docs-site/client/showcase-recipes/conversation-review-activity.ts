import { html, render } from 'lit';
import '../../../packages/core/dist/components/activity-line/activity-line.js';
import '../../../packages/core/dist/components/list-row/list-row.js';
import '../../../packages/core/dist/components/reasoning-panel/reasoning-panel.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import '../../../packages/core/dist/components/timeline/timeline.js';
import '../../../packages/core/dist/components/tool-call-card/tool-call-card.js';
import type { TimelineEntry } from '../../../packages/core/dist/components/timeline/timeline.js';

const checks: TimelineEntry[] = [
  { id: 'log', title: 'Read the overnight log', actor: 'Inventory assistant', at: '09:41', detail: 'Found ramp R2 in bay 2.', tone: 'success' },
  { id: 'inspection', title: 'Read the inspection register', actor: 'Safety assistant', at: '09:42', detail: 'The inspection record has no sign-off.', tone: 'success' },
  { id: 'match', title: 'Matched the record to the west dock', actor: 'Dispatch assistant', at: '09:42', detail: 'The number in both sources was R2.', tone: 'success' },
];

const runs = [
  {
    label: 'Inventory assistant', assignment: 'Find the loading ramp', outcome: 'R2 is in bay 2.',
    tool: 'look_up_inventory', input: { dock: 'west' }, output: { asset: 'R2', bay: 2 }, milliseconds: 560,
  },
  {
    label: 'Safety assistant', assignment: 'Check the inspection sign-off', outcome: 'The inspection has no sign-off.',
    tool: 'look_up_inspection', input: { asset: 'R2' }, output: { signed: false }, milliseconds: 680,
  },
];

export function showHandoff(container: HTMLElement): void {
  const finished = new Set(runs);
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.className = 'muted';
  container.after(status);

  const replay = () => {
    if (finished.size !== runs.length) return;
    finished.clear();
    status.textContent = 'Both subagents are checking the records.';
    paint();
    for (const [index, run] of runs.entries()) {
      // This is a local replay of two jobs that were active together.
      window.setTimeout(() => {
        finished.add(run);
        paint();
        status.textContent = finished.size === runs.length ? 'Both subagents have returned.' : `${run.label} returned. One check is still running.`;
      }, [850, 1700][index]);
    }
  };

  const paint = () => render(html`
    <dl class="review-context">
      <dt>From</dt><dd>Dispatch assistant</dd>
      <dt>To</dt><dd>Safety assistant</dd>
      <dt>Reason</dt><dd>Ramp R2 has no sign-off.</dd>
      <dt>Context</dt><dd>West dock overnight log and ramp R2 inspection record.</dd>
      <dt>Continues in</dt><dd>Safety review for the incoming shift.</dd>
    </dl>
    <details>
      <summary>Tool activity · 3 checks · 1.24 s</summary>
      <div class="review-tool-list">
        <aui-activity-line activity="Matched both ramp records" phase="succeeded"></aui-activity-line>
        <aui-timeline label="Inspection activity" order="oldest-first" .entries=${checks}></aui-timeline>
        <aui-reasoning-panel label="Decision summary" summary="The sign-off is the remaining prerequisite."
          detail="The overnight log identifies the ramp. The inspection register tells the next shift which sign-off is missing."></aui-reasoning-panel>
      </div>
    </details>
    <details>
      <summary>2 subagents · ${finished.size} returned</summary>
      <button type="button" aria-disabled=${String(finished.size !== runs.length)} @click=${replay}>Replay subagent checks</button>
      <ul class="review-subagents">
        ${runs.map(run => {
          const complete = finished.has(run);
          return html`
            <li>
              <aui-list-row .title=${run.label} .snippet=${run.assignment} .meta=${complete ? run.outcome : ''}></aui-list-row>
              <aui-status-pill .label=${complete ? 'Complete' : 'Checking'} .tone=${complete ? 'success' : 'info'}></aui-status-pill>
              <aui-tool-call-card
                .toolName=${run.tool}
                .phase=${complete ? 'succeeded' : 'running'}
                .summary=${complete ? run.outcome : run.assignment}
                .input=${run.input}
                .output=${complete ? run.output : null}
                .durationMs=${complete ? run.milliseconds : null}
                show-payloads
              ></aui-tool-call-card>
            </li>
          `;
        })}
      </ul>
    </details>
  `, container);
  paint();
}
