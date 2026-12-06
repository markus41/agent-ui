import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import '../../../packages/core/dist/components/tabs/tabs.js';
import '../../../packages/core/dist/components/undo-receipt/undo-receipt.js';
import { planAlternatives } from '../../../examples/mcp-workspace/plan-review.mjs';
import { runPlanChecks } from './plan-review-job.ts';
import { initialRevisions, nextRevision, proposedSlot, revisionLabel, type Proposal, type Revision } from './plan-review-model.ts';
import {
  checksPanel, comparePanel, currentPanel, historyPanel, proposalPanel, type Alternative,
} from './plan-review-panels.ts';

type Job = { controller: AbortController; checked: number; base: Revision; slot: Alternative };
type Receipt = { applied: Revision; previous: Revision };
const tabs = [
  { id: 'current', label: 'Current' }, { id: 'compare', label: 'Compare' }, { id: 'history', label: 'History' },
];
const root = document.getElementById('plan-review');
if (root) mountPlanReview(root);

function mountPlanReview(root: HTMLElement) {
  let [current, compareWith] = initialRevisions;
  let history = [compareWith];
  let selected = planAlternatives[0];
  let tab = 'current';
  let offlineOnce = true;
  let job: Job | undefined;
  let issue = '';
  let proposal: Proposal | undefined;
  let receipt: Receipt | undefined;
  let announcement = '';
  const focus = (id: string) => root.querySelector<HTMLElement>('#' + id)?.focus();

  function resetCheck() {
    const previous = job;
    job = undefined;
    previous?.controller.abort();
    issue = '';
  }

  function returnToOrigin(target: Proposal | undefined) {
    paint();
    focus(target?.kind === 'restore' ? 'plan-restore-' + target.target.number : 'plan-start');
  }

  function cancelChecks() {
    resetCheck();
    announcement = 'Checks canceled. The current plan stayed on ' + revisionLabel(current).toLowerCase() + '.';
    returnToOrigin(undefined);
  }

  function pick(slot: Alternative) {
    if (slot === selected) return;
    resetCheck();
    proposal = undefined;
    selected = slot;
    paint();
  }

  async function startChecks() {
    if (job || proposal || current.slot.capacity !== null) return;
    issue = '';
    announcement = '';
    const pending = { controller: new AbortController(), checked: 0, base: current, slot: selected };
    job = pending;
    paint();
    focus('plan-check-title');
    const result = await runPlanChecks(pending.controller.signal, offlineOnce, checked => {
      if (job !== pending) return;
      pending.checked = checked;
      paint();
    });
    if (job !== pending || pending.base !== current) return;
    job = undefined;
    if (result._tag === 'Success') {
      proposal = { kind: 'replan', base: current, slot: pending.slot };
      paint();
      focus('plan-proposal-title');
      return;
    }
    offlineOnce = false;
    issue = 'The sample dock feed did not respond. Retry checks for this window.';
    paint();
    focus('plan-start');
  }

  function restore(target: Revision) {
    resetCheck();
    proposal = { kind: 'restore', base: current, target };
    paint();
    focus('plan-proposal-title');
  }

  function discard() {
    const previous = proposal;
    proposal = undefined;
    returnToOrigin(previous);
  }

  function activate(next: Revision, status: string) {
    resetCheck();
    proposal = undefined;
    history = [current, ...history];
    compareWith = current;
    current = next;
    tab = 'current';
    announcement = status;
    paint();
    focus('plan-active-title');
  }

  function confirm() {
    if (proposal?.base !== current) return;
    const restoring = proposal.kind === 'restore';
    const next = nextRevision(current, proposedSlot(proposal), restoring ? 'Restored' : 'Replanned',
      proposal.kind === 'restore' ? proposal.target.number : undefined);
    receipt = { applied: next, previous: current };
    activate(next, revisionLabel(next) + ' is now current.');
  }

  function undo() {
    if (receipt?.applied !== current) return;
    const next = nextRevision(current, receipt.previous.slot, 'Undone', receipt.applied.number);
    receipt = undefined;
    activate(next, 'Change undone. ' + revisionLabel(next) + ' is now current.');
  }

  function chooseTab(event: Event) {
    const id: unknown = event instanceof CustomEvent ? event.detail?.id : undefined;
    if (!tabs.some(item => item.id === id) || typeof id !== 'string') return;
    if (job) announcement = 'Checks canceled. Open Current to review a replacement window.';
    resetCheck();
    proposal = undefined;
    tab = id;
    paint();
  }

  function selectRevision(event: Event) {
    if (!(event.target instanceof HTMLSelectElement)) return;
    const number = Number(event.target.value);
    const revision = history.find(item => item.number === number);
    if (!revision) return;
    compareWith = revision;
    paint();
  }

  function jobView() {
    if (job) return checksPanel(job.checked, cancelChecks);
    if (current.slot.capacity !== null || proposal) return nothing;
    return html`<div class="plan-start">
      ${issue ? html`<p role="alert">${issue}</p>` : nothing}
      <button type="button" class="primary" id="plan-start" @click=${startChecks}>
        ${issue ? 'Retry checks' : 'Check replacement window'}
      </button>
    </div>`;
  }

  function tabView() {
    switch (tab) {
      case 'compare': return comparePanel(current, compareWith, history, selectRevision);
      case 'history': return historyPanel(current, history, restore);
      default: return html`${currentPanel(current, selected, pick)}${jobView()}`;
    }
  }

  function paint() {
    render(html`<div class="plan-active">
      <h2 id="plan-active-title" tabindex="-1">${revisionLabel(current)} · Current plan</h2>
      <aui-status-pill label=${current.slot.capacity === null ? 'Replacement needed' : 'Window available'}
        tone=${current.slot.capacity === null ? 'warning' : 'success'}></aui-status-pill>
      <p>${current.slot.label}</p>
    </div>
    <p class="plan-announcement" role="status">${announcement}</p>
    <aui-tabs aria-label="Plan revisions" .tabs=${tabs} .current=${tab} @aui-tab-selected=${chooseTab}>
      <div class="plan-content">
        ${proposal ? proposalPanel(proposal, confirm, discard) : tabView()}
        ${receipt && tab === 'current' ? html`<aui-undo-receipt action-summary=${revisionLabel(receipt.applied) + ' made current'}
          completed-at=${receipt.applied.at} phase="reversible" status-copy="Undo creates a revision with the previous window.">
          <button type="button" slot="actions" @click=${undo}>Undo revision</button>
        </aui-undo-receipt>` : nothing}
      </div>
    </aui-tabs>`, root);
  }

  paint();
  window.addEventListener('pagehide', () => {
    if (job) resetCheck();
  });
}
