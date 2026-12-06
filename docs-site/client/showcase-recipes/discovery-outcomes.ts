import { html, render } from 'lit';
import '../../../packages/core/dist/components/action-card/action-card.js';
import '../../../packages/core/dist/components/decision-log/decision-log.js';
import '../../../packages/core/dist/components/process-map/process-map.js';
import '../../../packages/core/dist/components/task-list/task-list.js';
import { TranscriptViewer } from '../../../packages/core/dist/components/transcript-viewer/transcript-viewer.js';
import { returnsAssignments, returnsDecisions, returnsProcess } from '../../../examples/mcp-workspace/discovery-outcomes.mjs';
import { interviewTurns } from '../../../examples/mcp-workspace/discovery-session.mjs';
import { eventText, focusControl } from './workspace-browser.ts';
import { mountSynthesis } from './discovery-synthesis.ts';

const assignments = returnsAssignments.map(({ source: _source, ...assignment }) => assignment);

export function mountOutcomes(root: HTMLElement) {
  const synthesis = root.querySelector<HTMLElement>('#discovery-synthesis');
  const output = root.querySelector<HTMLElement>('#discovery-outcomes-content');
  if (!synthesis || !output) return;
  const target: HTMLElement = output;
  let selectedTurn: (typeof interviewTurns)[number] | undefined;

  function selectSource(id: string) {
    const found = interviewTurns.find(turn => turn.id === id);
    if (!found) return;
    selectedTurn = found;
    paintResults();
  }

  async function openSource(id: string) {
    selectSource(id);
    const viewer = target.querySelector('aui-transcript-viewer');
    if (!(viewer instanceof TranscriptViewer)) return;
    await viewer.updateComplete;
    viewer.shadowRoot?.querySelector<HTMLElement>('[data-current] [part="time"]')?.focus();
  }

  function sourceEvent(event: Event) {
    void openSource(eventText(event, 'sourceId'));
  }

  function paintResults() {
    render(html`
      <h3 id="discovery-results-title" tabindex="-1">Returns interview outcomes</h3>
      <section class="discovery-outcome-panel" aria-label="Process map">
        <h4>Process map</h4>
        <aui-process-map label="Returns approval process" .steps=${returnsProcess} interactive
          @aui-process-map-source-requested=${sourceEvent}></aui-process-map>
      </section>
      <div class="discovery-decision-columns">
        <section class="discovery-outcome-panel" aria-label="Agreements and proposals">
          <h4>Agreements and proposals</h4>
          <aui-decision-log label="Returns interview decisions" .decisions=${returnsDecisions} time-zone="UTC"
            @aui-decision-log-source-open-requested=${sourceEvent}></aui-decision-log>
        </section>
        <section class="discovery-outcome-panel" aria-label="Assignments">
          <h4>Assignments</h4>
          <aui-task-list label="Returns interview assignments" .tasks=${assignments}></aui-task-list>
          ${returnsAssignments.map(assignment => html`<div>
            <button type="button" @click=${() => openSource(assignment.source.id)}>
              Open ${assignment.source.label} for this assignment
            </button>
          </div>`)}
        </section>
      </div>
      <section class="discovery-outcome-panel discovery-outcome-transcript" aria-label="Outcome source transcript">
        <h4>Source transcript</h4>
        <aui-transcript-viewer label="Returns outcomes transcript" .turns=${interviewTurns}
          .currentTime=${selectedTurn?.start ?? -1}
          @aui-transcript-viewer-seek-requested=${(event: Event) => selectSource(eventText(event, 'turnId'))}></aui-transcript-viewer>
      </section>`, target);
  }

  function present() {
    target.hidden = false;
    paintResults();
    focusControl(target, 'discovery-results-title');
  }

  mountSynthesis(synthesis, present);
}
