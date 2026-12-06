import { html } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { captureUrl, comparisonEligibility } from './evidence.ts';
import type { Capture, Eligibility, Pair } from './evidence.ts';

type Mode = 'side-by-side' | 'wipe';
type Side = 'before' | 'after';
export type ComparisonState = { mode: Mode; reveal: number; zoom: Record<Side, number> };

export function initialComparison(): ComparisonState {
  return { mode: 'side-by-side', reveal: 50, zoom: { before: 1, after: 1 } };
}

export function captureImage(capture: Capture, { alt = capture.caption, zoom = 1 } = {}) {
  return html`<img src=${captureUrl(capture)} alt=${alt} width=${capture.width} height=${capture.height}
    style=${styleMap({ '--capture-zoom': String(zoom) })}>`;
}

function provenance(capture: Capture, side: Side) {
  return html`<strong>${side === 'before' ? 'Before' : 'After'}</strong>
    <span class="capture-revision"><code title=${capture.revision}>${capture.revision.slice(0, 7)}</code>
      <span>${capture.frame}</span></span>
    <span>${capture.source}</span><span>${capture.caption}</span>`;
}

function figure(capture: Capture, side: Side, state: ComparisonState, update: Update) {
  return html`<figure>
    <div class="capture-window zoomable" tabindex=${state.zoom[side] > 1 ? '0' : '-1'} role="group"
      aria-label=${`${side === 'before' ? 'Before' : 'After'} capture view`}>
      ${captureImage(capture, { zoom: state.zoom[side] })}
    </div>
    <figcaption>${provenance(capture, side)}</figcaption>
    <label class="zoom-control"><span>${side === 'before' ? 'Before' : 'After'} zoom</span>
      <select aria-label=${side === 'before' ? 'Before zoom' : 'After zoom'} .value=${String(state.zoom[side])} @change=${(event: Event) => {
        if (!(event.target instanceof HTMLSelectElement)) return;
        update({ ...state, zoom: { ...state.zoom, [side]: Number(event.target.value) } });
      }}>
        <option value="1">100%</option><option value="1.5">150%</option><option value="2">200%</option>
      </select>
    </label>
  </figure>`;
}

type Update = (state: ComparisonState) => void;
type Matched = Extract<Eligibility, { kind: 'matched' }>;

function wipe({ before, after }: Matched, state: ComparisonState, update: Update) {
  return html`<div class="wipe-preview" aria-hidden="true" dir="ltr"
      style=${styleMap({ '--reveal': `${state.reveal}%` })}>
      ${captureImage(before, { alt: '' })}
      <div class="wipe-after">${captureImage(after, { alt: '' })}</div>
      <span class="wipe-divider"></span>
    </div>
    <label class="wipe-control" dir="ltr">
      <span>After visible</span><output aria-hidden="true">${state.reveal}%</output>
      <input type="range" aria-label="After visible" min="0" max="100" .value=${String(state.reveal)}
        aria-valuetext=${`${state.reveal}% after visible`}
        @input=${(event: Event) => {
          if (!(event.target instanceof HTMLInputElement)) return;
          update({ ...state, reveal: event.target.valueAsNumber });
        }}>
    </label>
    <div class="capture-columns">
      <div class="capture-caption">${provenance(before, 'before')}</div>
      <div class="capture-caption">${provenance(after, 'after')}</div>
    </div>`;
}

export function comparisonStage(pair: Pair, state: ComparisonState, update: Update, eligibility = comparisonEligibility(pair)) {
  if (eligibility.kind === 'unavailable') {
    return html`<div class="comparison-fallback">
      <aui-status-pill tone="warning" label="Comparison unavailable"></aui-status-pill>
      <p><strong>${eligibility.reason}</strong></p>
      <p>${pair.observation}</p>
    </div>`;
  }
  return html`<div class="comparison-toolbar">
    <div class="view-switch" role="group" aria-label="Comparison view">
      <button type="button" aria-pressed=${state.mode === 'side-by-side'}
        @click=${() => update({ ...state, mode: 'side-by-side' })}>Side by side</button>
      <button type="button" aria-pressed=${state.mode === 'wipe'}
        @click=${() => update({ ...state, mode: 'wipe' })}>Wipe</button>
    </div>
    <aui-status-pill tone="success" label="Matched captures"></aui-status-pill>
  </div>
  ${state.mode === 'wipe' ? wipe(eligibility, state, update) : html`
    <div class="capture-columns">
      ${figure(eligibility.before, 'before', state, update)}
      ${figure(eligibility.after, 'after', state, update)}
    </div>`}
  <p class="observation"><strong>Observed change</strong> ${pair.observation}</p>`;
}
