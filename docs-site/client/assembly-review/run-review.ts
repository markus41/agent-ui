import { html, nothing } from 'lit';
import '../../../packages/core/dist/components/activity-line/activity-line.js';
import '../../../packages/core/dist/components/drawer/drawer.js';
import '../../../packages/core/dist/components/fact-grid/fact-grid.js';
import '../../../packages/core/dist/components/filter-bar/filter-bar.js';
import '../../../packages/core/dist/components/flow/flow.js';
import '../../../packages/core/dist/components/output-tray/output-tray.js';
import '../../../packages/core/dist/components/progress/progress.js';
import '../../../packages/core/dist/components/record-list/record-list.js';
import '../../../packages/core/dist/components/stat-tile/stat-tile.js';
import { eventText } from '../showcase-recipes/workspace-browser.ts';
import { currentStep, decisionFilters, runAttachment, savedRuns, trustScore, type RunFilter, type RunStep, type SavedRun } from './saved-runs.ts';

const records = (runs: readonly SavedRun[]) => runs.map(run => ({
  id: run.id, title: run.plan.draft.title, kind: run.decision,
  note: run.target + ' · ' + currentStep(run).label, meta: run.updated,
}));

export function listRuns(runs: readonly SavedRun[], active: RunFilter, setFilter: (filter: RunFilter) => void, select: (id: string) => void) {
  const options = decisionFilters.map(label => ({
    id: label, label, count: label === 'All runs' ? savedRuns.length : savedRuns.filter(run => run.decision === label).length,
  }));
  return html`<section class="run-directory" aria-labelledby="run-list-title">
    <h2 id="run-list-title">Saved runs</h2>
    <aui-filter-bar label="Filter by decision" .options=${options} .selected=${active}
      @aui-filter-selected=${(event: Event) => {
        const value = decisionFilters.find(filter => filter === eventText(event, 'id'));
        if (value) setFilter(value);
      }}></aui-filter-bar>
    <aui-record-list label="Assembly runs" selectable .records=${records(runs)}
      @aui-record-list-activated=${(event: Event) => select(eventText(event, 'id'))}></aui-record-list>
  </section>`;
}

function activity(step: RunStep) {
  return step.phase === 'completed' ? 'succeeded' : 'failed';
}

export function runPipeline(run: SavedRun, inspect: (step: RunStep) => void) {
  return html`<section aria-labelledby="pipeline-title">
    <h3 id="pipeline-title">Pipeline</h3>
    <ol class="run-steps">
      ${run.steps.map(step => html`<li>
        ${step.phase === 'pending' ? html`<p>${step.label} · Awaiting decision</p>` : html`
          <aui-activity-line .activity=${step.label} .phase=${activity(step)} .detail=${step.duration}></aui-activity-line>`}
        <button type="button" @click=${() => inspect(step)}>Inspect <span class="sr-only">${step.label}</span></button>
      </li>`)}
    </ol>
  </section>`;
}

export function trustBreakdown(run: SavedRun, baseline: SavedRun) {
  const score = trustScore(run);
  const possible = run.steps.reduce((sum, step) => sum + step.possible, 0);
  const difference = score - trustScore(baseline);
  const comparison = difference === 0 ? 'Matches Harbor sandbox' : `${Math.abs(difference)} points ${difference < 0 ? 'below' : 'above'} Harbor sandbox`;
  const facts = run.steps.map(step => ({
    id: step.id, term: step.label, value: step.points + ' of ' + step.possible + ' points', note: step.check,
  }));
  return html`<section class="run-trust" aria-labelledby="trust-title">
    <h3 id="trust-title">Trust breakdown</h3>
    <aui-stat-tile label="Evidence confirmed" .value=${score} .caption=${comparison}></aui-stat-tile>
    <aui-progress label="Evidence points" .value=${score} .max=${possible}></aui-progress>
    <aui-fact-grid label="Evidence by check" .facts=${facts}></aui-fact-grid>
  </section>`;
}

function stepContents(run: SavedRun, step: RunStep, artifact: boolean, showArtifact: () => void) {
  const items = step.attachment ? [{ key: step.attachment, title: step.attachment, artifactType: 'JSON' }] : [];
  return html`<div class="step-inspector">
      <h3 id="step-title" tabindex="-1">${step.label}</h3>
      <aui-fact-grid label="Step details" .facts=${[
        { id: 'input', term: 'Input', value: step.input },
        { id: 'output', term: 'Output', value: step.output },
        { id: 'check', term: 'Check', value: step.check },
        { id: 'duration', term: 'Duration', value: step.duration },
      ]}></aui-fact-grid>
      <h3>Step log</h3>
      <pre tabindex="0" aria-label="Step log">${step.log}</pre>
      ${items.length ? html`<aui-output-tray label="Step artifacts" .items=${items}
        @aui-output-item-open-requested=${showArtifact}></aui-output-tray>` : nothing}
      ${artifact ? html`<h3>${step.attachment}</h3><pre id="step-artifact" tabindex="-1">${JSON.stringify(runAttachment(run, step), null, 2)}</pre>` : nothing}
    </div>`;
}

export function stepInspector(run: SavedRun, step: RunStep | undefined, open: boolean,
  artifact: boolean, showArtifact: () => void, close: () => void, navigate: (event: Event) => void) {
  const steps = run.steps.map(item => ({ id: item.id, label: item.label, status: item.phase }));
  return html`<aui-drawer class="run-inspector" heading="Step inspector" .open=${open} dismissible @aui-drawer-dismissed=${close}>
    ${step ? html`<aui-flow label="Pipeline steps" .steps=${steps} .current=${step.id} @aui-flow-navigate=${navigate}>
      ${stepContents(run, step, artifact, showArtifact)}
    </aui-flow>` : nothing}
  </aui-drawer>`;
}
