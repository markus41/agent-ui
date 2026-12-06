import { html, nothing, render } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/action-card/action-card.js';
import '../../../packages/core/dist/components/data-grid/data-grid.js';
import '../../../packages/core/dist/components/decision-card/decision-card.js';
import '../../../packages/core/dist/components/stat-tile/stat-tile.js';
import '../../../packages/core/dist/components/decision-log/decision-log.js';
import '../../../packages/core/dist/components/diff-view/diff-view.js';
import '../../../packages/core/dist/components/timeline/timeline.js';
import { blockReason, hunks, keptHunks, pendingCount, proposal, revisionHistory, rubric, simulateDecision } from './proposal.ts';
import { pairs, previousRevision } from './fixtures.ts';
import { comparisonEligibility } from './evidence.ts';
import type { Decision, HunkChoice, Receipt, Selections } from './proposal.ts';
import type { Pair } from './evidence.ts';

export function reportLink(pair: Pair) {
  return html`<div class="report-links">
    <a href=${`./report-${pair.id}.html`}>Open comparison report</a>
    <a href=${`./report-${pair.id}.html`} download>Download report</a>
  </div>`;
}

export function rubricPanel() {
  return html`<section class="review-section" aria-labelledby="rubric-heading">
    <div class="section-heading"><h2 id="rubric-heading">Evidence verdict</h2>
      <aui-status-pill label="More evidence needed" tone="warning"></aui-status-pill></div>
    <div class="review-verdict">
      <aui-stat-tile label="Verified criteria" value="2" caption="Of 4 checks"></aui-stat-tile>
      <p>Scope includes two desktop comparisons. Compact alignment and night-watch handoff remain open.</p>
    </div>
    <aui-data-grid label="Evidence rubric"
      .columns=${[
        { key: 'criterion', label: 'Criterion' }, { key: 'result', label: 'Score' },
        { key: 'observed', label: 'Observation' },
      ]}
      .rows=${rubric}></aui-data-grid>
  </section>`;
}

function hunksPanel(selections: Selections, locked: boolean, select: (id: string, choice: HunkChoice) => void) {
  return html`<div class="hunk-list">
    <p role="status">${pendingCount(selections)} pending · ${keptHunks(selections).length} kept</p>
    ${repeat(hunks, hunk => hunk.id, hunk => html`<article class="hunk">
      <h3>${hunk.title}</h3>
      <code>${hunk.file}</code>
      <aui-diff .beforeText=${hunk.before} .afterText=${hunk.after}></aui-diff>
      <fieldset ?disabled=${locked}>
        <legend>${hunk.title}</legend>
        ${(['keep', 'discard'] satisfies HunkChoice[]).map(choice => html`<label>
          <input type="radio" name=${hunk.id} value=${choice}
            .checked=${selections.get(hunk.id) === choice}
            @change=${() => select(hunk.id, choice)}>
          ${choice === 'keep' ? 'Keep change' : 'Discard change'}
        </label>`)}
      </fieldset>
    </article>`)}
  </div>`;
}

function impact(selections: Selections) {
  const kept = keptHunks(selections);
  return html`<div class="impact">
    <h3>Impact preview</h3>
    <aui-decision-card summary="Reviewed dispatch resources" status-copy="Before confirmation"
      question="Which resources would the kept changes affect?">
      <div slot="fields">
        <aui-fact-grid label="Impact scope" .facts=${[
          { id: 'source', term: 'Source', value: proposal.source },
          { id: 'count', term: 'Resources affected', value: String(kept.length) },
          { id: 'excluded', term: 'Outside scope', value: 'Compact view and night-watch handoff' },
        ]}></aui-fact-grid>
        ${kept.length ? html`
          <aui-data-grid label="Affected resources"
            .columns=${[{ key: 'scope', label: 'Resource' }, { key: 'effect', label: 'Change' }]}
            .rows=${kept.map(({ scope, effect }) => ({ scope, effect }))}></aui-data-grid>
        ` : html`<p>No changes selected.</p>`}
      </div>
    </aui-decision-card>
  </div>`;
}

function revisionPanel(revision: string, choose: (revision: string) => void) {
  return html`<details class="review-disclosure">
    <summary>Revision history</summary>
    <aui-timeline label="Revision history" .entries=${revisionHistory.map(entry => ({
      id: entry.revision, title: entry.title, at: `${entry.at.slice(11, 16)} UTC`,
      detail: `${entry.at.slice(0, 10)} · ${entry.revision} · ${entry.detail}`,
    }))}></aui-timeline>
    <div class="revision-choices" role="group" aria-label="Revision to inspect">
      ${revisionHistory.map(entry => html`<button type="button" class="review-button"
        aria-pressed=${entry.revision === revision} @click=${() => choose(entry.revision)}>${entry.title}</button>`)}
    </div>
    ${revision === previousRevision ? html`<div class="historical-diff">
      <p>This revision removed the dispatch notes.</p>
      <aui-diff .beforeText=${'West Dock: Tide advisory'} .afterText=${''}></aui-diff>
    </div>` : nothing}
  </details>`;
}

function evidenceMedia() {
  const matched = pairs.filter(pair => comparisonEligibility(pair).kind === 'matched');
  return html`<details class="review-disclosure">
    <summary>Images and replay</summary>
    <ul class="decision-reports">
      ${matched.map(pair => html`<li><a href=${`./report-${pair.id}.html`}>${pair.title} comparison</a></li>`)}
    </ul>
    <video controls preload="none" poster="./captures/route-board-after.png" aria-label="Harbor dispatch capture replay">
      <source src="./captures/harbor-replay.webm" type="video/webm">
    </video>
    <p><strong>Replay transcript.</strong> The route board shows West Dock on hold for a tide advisory. The departure detail shows the next check at 08:45.</p>
  </details>`;
}

function receiptPanel(receipt: Receipt) {
  const decisionText = receipt.decision === 'approved' ? 'Approved in simulation' : 'Declined in simulation';
  const names = hunks.filter(hunk => receipt.hunkIds.includes(hunk.id)).map(hunk => hunk.title);
  return html`<section class="receipt" aria-labelledby="receipt-heading">
    <h3 id="receipt-heading" tabindex="-1">Decision receipt</h3>
    <aui-decision-log label="Simulated decision" time-zone="UTC"
      .decisions=${[{ id: receipt.requestId, text: decisionText, status: 'agreed', at: receipt.recordedAt, decidedBy: 'Local reviewer' }]}>
    </aui-decision-log>
    <aui-fact-grid label="Recorded decision" .facts=${[
      { id: 'request', term: 'Request', value: receipt.requestId },
      { id: 'source', term: 'Source', value: receipt.source },
      { id: 'revision', term: 'Revision', value: receipt.revision },
      { id: 'time', term: 'Recorded at (UTC)', value: receipt.recordedAt },
      { id: 'decision', term: 'Decision', value: decisionText },
      { id: 'execution', term: 'Execution', value: 'Not run' },
      { id: 'changes', term: 'Changes in approval', value: names.join(', ') || 'None' },
    ]}></aui-fact-grid>
  </section>`;
}

type Context = { revision: string; selections: Selections; receipt: Receipt | undefined };

function actions(context: Context, decide: (decision: Decision) => void) {
  const { revision, receipt } = context;
  const reason = blockReason(context);
  const historical = revision !== proposal.revision;
  if (historical || receipt) return html`<p role="status">${reason}</p>`;
  return html`<aui-action-card phase="offered"
    summary="Record the decision for this proposal" status-copy="Simulation only">
    <p>${reason || 'The approval will include only the changes marked Keep.'}</p>
    <button slot="actions" type="button" ?disabled=${Boolean(reason)}
      @click=${() => decide('approved')}>Simulate approval</button>
    <button slot="actions" type="button" @click=${() => decide('declined')}>Simulate decline</button>
  </aui-action-card>`;
}

export function mountDecision(root: HTMLElement) {
  let revision = proposal.revision;
  let receipt: Receipt | undefined;
  const selections = new Map<string, HunkChoice>();

  function select(id: string, choice: HunkChoice) {
    if (receipt) return;
    selections.set(id, choice);
    show();
  }

  function choose(next: string) {
    revision = next;
    show();
  }

  function decide(decision: Decision) {
    const next = simulateDecision({ revision, selections, receipt, decision });
    if (!next) return;
    receipt = next;
    show();
    root.querySelector<HTMLElement>('#receipt-heading')?.focus();
    root.dispatchEvent(new CustomEvent('evidence-example-decided', {
      detail: structuredClone(next), bubbles: true,
    }));
  }

  function show() {
    const historical = revision !== proposal.revision;
    render(html`<section class="review-section decision-section" aria-labelledby="decision-heading">
      <div class="section-heading"><h2 id="decision-heading">Proposal decision</h2>
        <aui-status-pill label="Local simulation"></aui-status-pill>
      </div>
      <aui-fact-grid label="Proposal identity" .facts=${[
        { id: 'source', term: 'Source', value: proposal.source },
        { id: 'request', term: 'Request', value: proposal.id },
        { id: 'base', term: 'Base revision', value: proposal.baseRevision },
        { id: 'target', term: 'Revision in view', value: revision },
        { id: 'time', term: 'Simulated time (UTC)', value: proposal.simulatedAt },
        { id: 'expiry', term: 'Fixture cutoff (UTC)', value: proposal.expiresAt },
      ]}></aui-fact-grid>
      ${revisionPanel(revision, choose)}
      ${evidenceMedia()}
      ${historical ? nothing : html`${hunksPanel(selections, Boolean(receipt), select)}${impact(selections)}`}
      ${actions({ revision, selections, receipt }, decide)}
      ${receipt ? receiptPanel(receipt) : nothing}
    </section>`, root);
  }

  show();
}
