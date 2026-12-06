import { html, render } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import '../../../packages/core/dist/components/fact-grid/fact-grid.js';
import { captureImage, comparisonStage, initialComparison } from './comparison.ts';
import { mountDecision, reportLink, rubricPanel } from './decision.ts';
import { captureUrl, comparisonEligibility } from './evidence.ts';
import { findings, pairs } from './fixtures.ts';
import type { ComparisonState } from './comparison.ts';
import type { EvidenceReference, Pair } from './evidence.ts';

type Detail = { reference: EvidenceReference; invoker: HTMLButtonElement };
type Jump = (event: Event, reference: EvidenceReference) => void;

function findingsPanel(selected: EvidenceReference | undefined, expanded: EvidenceReference | undefined, open: Jump) {
  return html`<aside class="findings" aria-labelledby="findings-heading">
    <h2 id="findings-heading">Findings</h2>
    <ol>${repeat(findings, finding => finding.id, ({ reference, title, label, tone, note }) => html`<li>
      <aui-status-pill label=${label} tone=${tone}></aui-status-pill>
      <button type="button" class="source-link" aria-controls="evidence-stage"
        aria-current=${selected === reference}
        aria-expanded=${expanded === reference}
        @click=${(event: Event) => open(event, reference)}>${title}</button>
      <p>${note}</p>
    </li>`)}</ol>
  </aside>`;
}

function storyboard(active: Pair, invoker: HTMLButtonElement | undefined, chooser: (pair: Pair) => void, open: Jump) {
  return html`<section class="storyboard" aria-labelledby="storyboard-heading">
    <h2 id="storyboard-heading">Storyboard</h2>
    <ul>${repeat(pairs, pair => pair.id, pair => html`<li>
      <button type="button" class="storyboard-choice" aria-pressed=${active.id === pair.id}
        @click=${() => chooser(pair)}>
        <span class="story-thumbnail" aria-hidden="true">${pair.after ? captureImage(pair.after, { alt: '' }) : html`<span>No image</span>`}</span>
        <strong>${pair.title}</strong>
        <span>${pair.after?.freshness ?? 'Source unavailable'} · ${comparisonEligibility(pair).kind === 'matched' ? 'Matched' : 'Needs capture'}</span>
      </button>
      <button type="button" class="source-link" aria-controls="evidence-stage"
        aria-expanded=${invoker?.dataset.storySource === pair.id} data-story-source=${pair.id}
        @click=${(event: Event) => open(event, { pair, capture: pair.after, region: pair.title })}>Open ${pair.title.toLowerCase()} source</button>
    </li>`)}</ul>
  </section>`;
}

function detailPanel({ reference }: Detail, back: () => void) {
  const { capture, pair, region } = reference;
  return html`<div class="evidence-detail">
    <button type="button" class="back-button" @click=${back}>Back to review</button>
    <h2 tabindex="-1" data-detail-heading>${region}</h2>
    ${capture ? html`<aui-status-pill label=${capture.freshness}></aui-status-pill>
      <figure>
        <div class="capture-window">${captureImage(capture)}</div>
        <figcaption>${capture.caption}</figcaption>
      </figure>
      <aui-fact-grid label="Capture provenance" .facts=${[
        { id: 'source', term: 'Source', value: capture.source },
        { id: 'identity', term: 'Capture', value: capture.id },
        { id: 'revision', term: 'Revision', value: capture.revision },
        { id: 'settings', term: 'Settings', value: `${capture.width} × ${capture.height} · ${capture.settings}` },
        { id: 'time', term: 'Captured at', value: capture.capturedAt },
      ]}></aui-fact-grid>
      <a href=${captureUrl(capture)} download>Download full frame</a>` : html`
        <aui-status-pill tone="warning" label="Source unavailable"></aui-status-pill>
        <p>${pair.observation}</p>`}
  </div>`;
}

function mountReview(root: HTMLElement) {
  let active: Pair = pairs[0];
  let detail: Detail | undefined;
  let selection: EvidenceReference | undefined;
  const comparisons = new Map<string, ComparisonState>();

  function back() {
    const invoker = detail?.invoker;
    detail = undefined;
    show();
    invoker?.focus();
  }

  function open(event: Event, reference: EvidenceReference) {
    if (!(event.currentTarget instanceof HTMLButtonElement)) return;
    active = reference.pair;
    selection = reference;
    detail = { reference, invoker: event.currentTarget };
    show();
    root.querySelector<HTMLElement>('[data-detail-heading]')?.focus();
  }

  function choose(pair: Pair) {
    active = pair;
    detail = undefined;
    selection = undefined;
    show();
    root.querySelector<HTMLElement>('[data-comparison-heading]')?.focus();
  }

  function update(state: ComparisonState) {
    comparisons.set(active.id, state);
    show();
  }

  function show() {
    render(html`<div class="review-layout">
      <section class="evidence-stage" id="evidence-stage" aria-label="Evidence">
        ${detail ? detailPanel(detail, back) : html`
          <h2 data-comparison-heading tabindex="-1">${active.title}</h2>
          ${comparisonStage(active, comparisons.get(active.id) ?? initialComparison(), update)}
          ${reportLink(active)}
        `}
      </section>
      ${findingsPanel(selection, detail?.reference, open)}
    </div>
    ${storyboard(active, detail?.invoker, choose, open)}
    ${rubricPanel()}`, root);
  }

  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !detail) return;
    event.preventDefault();
    back();
  });
  show();
}

const root = document.getElementById('review');
if (root) mountReview(root);
const decision = document.getElementById('review-decision');
if (decision) mountDecision(decision);
