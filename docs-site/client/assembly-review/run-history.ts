import { html, render } from 'lit';
import { eventText } from '../showcase-recipes/workspace-browser.ts';
import { currentStep, savedRuns, type RunFilter, type RunStep, type SavedRun } from './saved-runs.ts';
import { listRuns, runPipeline, stepInspector, trustBreakdown } from './run-review.ts';

function mount(root: HTMLElement) {
  const initial = new URLSearchParams(location.search);
  let filter: RunFilter = 'All runs';
  let selected: SavedRun = savedRuns.find(run => run.id === initial.get('run')) ?? savedRuns[0]!;
  let step = selected.steps.find(item => item.id === initial.get('step'));
  let inspectorOpen = Boolean(step);
  let artifact = false;

  const visibleRuns = () => savedRuns.filter(run => filter === 'All runs' || run.decision === filter);

  function setFilter(value: RunFilter) {
    filter = value;
    if (!visibleRuns().includes(selected)) selected = visibleRuns()[0] ?? savedRuns[0]!;
    paint();
  }

  function select(id: string) {
    const run = savedRuns.find(candidate => candidate.id === id);
    if (!run) return;
    selected = run;
    paint();
    root.querySelector<HTMLElement>('#run-title')?.focus();
  }

  function inspect(next: RunStep) {
    step = next;
    inspectorOpen = true;
    artifact = false;
    paint();
  }

  function showArtifact() {
    artifact = true;
    paint();
    root.querySelector<HTMLElement>('#step-artifact')?.focus();
  }

  function close() {
    inspectorOpen = false;
    paint();
  }

  function navigate(event: Event) {
    if (!inspectorOpen || eventText(event, 'from') !== step?.id) return;
    if (eventText(event, 'direction') === 'complete') {
      close();
      return;
    }
    const next = selected.steps.find(item => item.id === eventText(event, 'to'));
    if (!next) return;
    inspect(next);
    root.querySelector<HTMLElement>('#step-title')?.focus();
  }

  function paint() {
    const url = new URL(location.href);
    url.searchParams.set('run', selected.id);
    if (inspectorOpen && step) url.searchParams.set('step', step.id);
    else url.searchParams.delete('step');
    history.replaceState(history.state, '', url);
    render(html`
      ${listRuns(visibleRuns(), filter, setFilter, select)}
      <section class="run-detail" aria-labelledby="run-title">
        <header>
          <h2 id="run-title" tabindex="-1">${selected.plan.draft.title}</h2>
          <p>${selected.target} · ${selected.decision} · ${currentStep(selected).label}</p>
        </header>
        <div class="run-analysis">
          ${runPipeline(selected, inspect)}
          ${trustBreakdown(selected, savedRuns[0]!)}
        </div>
      </section>
      ${stepInspector(selected, step, inspectorOpen, artifact, showArtifact, close, navigate)}
    `, root);
  }

  paint();
}

const root = document.getElementById('saved-assembly-runs');
if (root) mount(root);
