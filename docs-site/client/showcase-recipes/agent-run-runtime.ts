import { html, nothing, render } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/list-row/list-row.js';
import '../../../packages/core/dist/components/select/select.js';
import { evidenceRuns, runEvidenceEvents } from '../../../examples/mcp-workspace/agent-run-evidence.mjs';
import { eventText, focusControl } from './workspace-browser.ts';
import { runDecision, runStream, type RunDecisionReceipt, type RunFixture } from './agent-run-review.ts';
import { runFrames, runReceiptStore } from './run-event-adapters.ts';
import { deliverRunFrame, runSources, type RunSource } from './run-fixture-transport.ts';

const runs: readonly RunFixture[] = evidenceRuns;

export function mountRunRuntime(root: HTMLElement, onAnswer: (id: string) => void) {
  const stores = new Map(runs.map(run => [run.runId, runReceiptStore(run.runId)]));
  const receipts = new Map<string, RunDecisionReceipt>();
  const openDecisions = new Set<string>();
  const playing = new Set<string>();
  let selected = runs[0];
  let source: RunSource = 'playback';
  let failure = '';
  let pendingFocus = '';

  function select(run: RunFixture) {
    selected = run;
    pendingFocus = '';
    failure = '';
    paint();
    focusControl(root, 'runtime-run-title');
  }

  function chooseSource(event: Event) {
    const target = runSources.find(item => item.id === eventText(event, 'value'));
    if (!target) return;
    source = target.id;
    paint();
  }

  async function play(run: RunFixture) {
    if (playing.has(run.runId)) return;
    const via = source;
    const store = runReceiptStore(run.runId);
    stores.set(run.runId, store);
    playing.add(run.runId);
    failure = '';
    paint();
    function onFrame(input: unknown) {
      if (!store.receive(input) || selected !== run) return;
      if (pendingFocus && store.read().decisionId === pendingFocus) showDecision(pendingFocus);
      else paint();
    }
    try {
      for (const frame of runFrames(run.runId, runEvidenceEvents(run))) {
        await new Promise(resolve => setTimeout(resolve, 65));
        if (!root.isConnected) return;
        await deliverRunFrame(via, frame, onFrame);
      }
    } catch {
      if (selected === run) failure = 'Playback was interrupted. Replay the run to try again.';
    } finally {
      playing.delete(run.runId);
      if (root.isConnected && selected === run) paint();
    }
  }

  function showDecision(id: string) {
    if (selected.decision.id !== id || stores.get(selected.runId)?.read().decisionId !== id) return;
    pendingFocus = '';
    openDecisions.add(id);
    paint();
    focusControl(root, id);
  }

  function answer(run: RunFixture, id: string, choice: string) {
    if (selected !== run || run.decision.id !== id || receipts.has(id)) return;
    if (stores.get(run.runId)?.read().decisionId !== id || !openDecisions.has(id)) return;
    if (!run.decision.options.some(option => option.id === choice)) return;
    receipts.set(id, { runId: run.runId, decisionId: id, choice });
    paint();
    onAnswer(id);
    focusControl(root, id);
  }

  function paint() {
    const run = selected;
    const state = stores.get(run.runId)?.read();
    const busy = playing.has(run.runId);
    const receipt = receipts.get(run.decision.id);
    render(html`<section class="agent-runtime" aria-labelledby="runtime-title">
      <h2 id="runtime-title">Run review</h2>
      <div class="runtime-layout">
        <nav class="runtime-repositories" aria-label="Run repositories">
          <h3 id="runtime-repo-list" tabindex="-1">Repositories</h3>
          <ul>${repeat(runs, item => item.runId, item => html`
            <li><aui-list-row row-title=${item.repository} snippet=${item.title}
              .selected=${selected === item} @aui-list-row-activated=${() => select(item)}></aui-list-row></li>
          `)}</ul>
        </nav>
        <section class="runtime-detail" aria-labelledby="runtime-run-title">
          <button class="runtime-back" type="button" @click=${() => focusControl(root, 'runtime-repo-list')}>Back to repositories</button>
          <h3 id="runtime-run-title" tabindex="-1">${run.title}</h3>
          <div class="runtime-controls">
            <div><label for="runtime-source">Event source</label>
            <aui-select id="runtime-source" label="Event source" .value=${source}
              .options=${runSources.map(item => ({ value: item.id, label: item.label }))}
              @aui-select-changed=${chooseSource}></aui-select></div>
            <button type="button" aria-disabled=${busy} @click=${() => play(run)}>${busy ? 'Playing sample' : 'Replay sample run'}</button>
          </div>
          ${state ? runStream(state.model, run) : nothing}
          <p class="runtime-feedback" role="status">${failure || (busy ? 'Sample events are arriving.' : '')}</p>
          ${state?.decisionId === run.decision.id ? runDecision({
            run, receipt, open: openDecisions.has(run.decision.id), show: showDecision,
            answer: (id, choice) => answer(run, id, choice),
          }) : nothing}
        </section>
      </div>
    </section>`, root);
  }
  paint();
  return {
    async openDecision(id: string) {
      const run = runs.find(item => item.decision.id === id);
      if (!run) return;
      select(run);
      if (stores.get(run.runId)?.read().decisionId === id) {
        showDecision(id);
        return;
      }
      pendingFocus = id;
      await play(run);
    },
  };
}
