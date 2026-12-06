import { html, nothing } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/change-preview/change-preview.js';
import '../../../packages/core/dist/components/decision-card/decision-card.js';
import '../../../packages/core/dist/components/fact-grid/fact-grid.js';
import '../../../packages/core/dist/components/progress/progress.js';
import '../../../packages/core/dist/components/state-panel/state-panel.js';
import '../../../packages/core/dist/components/timeline/timeline.js';
import '../../../packages/core/dist/components/tooltip/tooltip.js';
import {
  capacityLabel, planAlternatives, planPhases, planTradeoffs, slotFacts,
} from '../../../examples/mcp-workspace/plan-review.mjs';
import { comparison, proposedSlot, revisionDetail, revisionLabel, type Proposal, type Revision } from './plan-review-model.ts';

export type Alternative = (typeof planAlternatives)[number];

export function currentPanel(current: Revision, selected: Alternative, pick: (slot: Alternative) => void) {
  if (current.slot.capacity === null) return gapPanel(current, selected, pick);
  return html`<section class="plan-panel" aria-labelledby="plan-window-title">
    <h2 id="plan-window-title">Dispatch window</h2>
    <aui-fact-grid label="Current dispatch plan" .facts=${slotFacts(current.slot)}></aui-fact-grid>
    <p>${current.slot.reason}</p>
  </section>`;
}

function gapPanel(current: Revision, selected: Alternative, pick: (slot: Alternative) => void) {
  return html`<section class="plan-panel" aria-labelledby="plan-alternative-title">
    <h2 id="plan-alternative-title">Choose a replacement window</h2>
    <p>${current.slot.reason}</p>
    <div class="plan-columns">
      <div class="plan-panel">
        <h3 id="plan-alternative-label">Available alternatives</h3>
        <div class="plan-choices" role="group" aria-labelledby="plan-alternative-label">
          ${planAlternatives.map(slot => html`<button type="button" aria-pressed=${slot.id === selected.id}
            @click=${() => pick(slot)}>
            <strong>${slot.label.split(' · ')[0]}</strong><span>${slot.delay} min later · ${capacityLabel(slot)}</span>
          </button>`)}
        </div>
        <details>
          <summary>Dock availability details</summary>
          <aui-state-panel label="Dock availability"
            .fields=${[{ id: 'gap', path: 'Reported West Dock capacity at 09:00 UTC', value: 'Unavailable' },
              ...planAlternatives.map(slot => ({ id: slot.id, path: slot.label, value: capacityLabel(slot) }))]}
          ></aui-state-panel>
        </details>
      </div>
      <section class="plan-panel" aria-labelledby="plan-tradeoff-title">
        <div class="plan-tradeoff-title">
          <h3 id="plan-tradeoff-title">Tradeoffs</h3>
          <aui-tooltip text="Spare capacity is the reported slot capacity minus the 18 assigned crates.">How capacity is calculated</aui-tooltip>
        </div>
        <aui-fact-grid label="Selected alternative" .facts=${planTradeoffs(selected)}></aui-fact-grid>
      </section>
    </div>
  </section>`;
}

function changePreview(from: Revision, to: Revision['slot']) {
  const hunks = comparison(from.slot, to);
  return hunks.length
    ? html`<aui-change-preview label="Dispatch plan changes" mode="text" disabled .hunks=${hunks}></aui-change-preview>`
    : html`<p>The dispatch window, capacity and assigned load are the same.</p>`;
}

export function comparePanel(
  current: Revision, previous: Revision, history: readonly Revision[], pick: (event: Event) => void,
) {
  return html`<section class="plan-panel" aria-labelledby="plan-compare-title">
    <h2 id="plan-compare-title">Compare plans</h2>
    <label for="plan-compare-select">Earlier revision</label>
    <select id="plan-compare-select" @change=${pick}>
      ${history.map(revision => html`<option value=${revision.number} .selected=${previous.number === revision.number}>${revisionLabel(revision)} · ${revision.reason}</option>`)}
    </select>
    <p>${revisionLabel(previous)} → ${revisionLabel(current)}</p>
    ${changePreview(previous, current.slot)}
  </section>`;
}

export function historyPanel(current: Revision, history: readonly Revision[], restore: (target: Revision) => void) {
  return html`<div class="plan-columns">
    <section class="plan-panel" aria-labelledby="plan-restore-title">
      <h2 id="plan-restore-title">Restore a revision</h2>
      <p>Restoring creates a new current revision and keeps the earlier plans.</p>
      <ul class="plan-history">
        ${repeat(history, revision => revision.number, revision => html`<li>
          <strong>${revisionLabel(revision)}</strong>
          <p>${revisionDetail(revision)}</p>
          <button type="button" id=${'plan-restore-' + revision.number}
            @click=${() => restore(revision)}>Review restore of revision ${revision.number}</button>
        </li>`)}
      </ul>
    </section>
    <section class="plan-panel" aria-labelledby="plan-timeline-title">
      <h2 id="plan-timeline-title">Revision timeline</h2>
      <aui-timeline label="Plan revisions" .entries=${[current, ...history].map((revision, index) => ({
        id: String(revision.number), title: revisionLabel(revision) + (index === 0 ? ' · Current' : ''),
        at: revision.at, detail: revisionDetail(revision), tone: index === 0 ? 'info' : 'neutral',
      }))}></aui-timeline>
    </section>
  </div>`;
}

export function checksPanel(checked: number, cancel: () => void) {
  const phase = planPhases[checked] ?? 'Preparing the revision preview';
  return html`<section class="plan-panel" aria-labelledby="plan-check-title">
    <h3 id="plan-check-title" tabindex="-1">Checking the replacement window</h3>
    <p role="status">${phase} · ${checked} of ${planPhases.length} checks complete</p>
    <aui-progress label="Plan checks complete" .value=${checked} .max=${planPhases.length}></aui-progress>
    <aui-state-panel label="Check status" .fields=${[{ id: 'phase', path: 'Current phase', value: phase }]}></aui-state-panel>
    <div class="workday-actions"><button type="button" @click=${cancel}>Cancel checks</button></div>
  </section>`;
}

export function proposalPanel(proposal: Proposal, confirm: () => void, discard: () => void) {
  const slot = proposedSlot(proposal);
  const restoring = proposal.kind === 'restore';
  return html`<section class="plan-panel plan-confirm" aria-labelledby="plan-proposal-title">
    <h2 id="plan-proposal-title" tabindex="-1">${restoring ? 'Review restoration' : 'Review the replacement window'}</h2>
    ${changePreview(proposal.base, slot)}
    <aui-decision-card summary=${slot.label} question="Make this the current dispatch plan?"
      status-copy="Confirmation required">
      <p slot="preview">${slot.reason}</p>
    </aui-decision-card>
    ${restoring ? html`<p>Restore ${revisionLabel(proposal.target)} as a new revision. Existing history stays available.</p>` : nothing}
    <div class="workday-actions">
      <button type="button" class="primary" @click=${confirm}>${restoring ? 'Restore as new revision' : 'Apply revision'}</button>
      <button type="button" @click=${discard}>Keep current plan</button>
    </div>
  </section>`;
}
