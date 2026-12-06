import { html, nothing, render } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/decision-card/decision-card.js';
import '../../../packages/core/dist/components/filter-bar/filter-bar.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import { captureImage, comparisonStage, initialComparison, type ComparisonState } from './comparison.ts';
import { captureUrl, type Capture } from './evidence.ts';
import { storyboardCollections, type StoryStep } from './storyboard-data.ts';
import { eventText } from '../showcase-recipes/workspace-browser.ts';

const options = storyboardCollections.map(collection => ({ id: collection.id, label: collection.title }));
const root = document.getElementById('storyboard-review');
if (root) mount(root);

function captureSource(label: string, capture: Capture, prototype: boolean) {
  return html`<li><strong>${label}</strong>
    <a href=${captureUrl(capture)} target="_blank" rel="noopener">Open ${label.toLowerCase()} image (opens in a new tab)</a>
    <span>${capture.width} × ${capture.height} · ${capture.settings}</span>
    <span>${prototype ? 'Image SHA-256' : 'Fixture revision'} <code>${capture.revision}</code></span>
    <time datetime=${capture.capturedAt}>${capture.capturedAt.slice(0, 10)}</time>
  </li>`;
}

function reviewNotes(step: StoryStep, prototype: boolean) {
  const passed = step.result === 'Pass';
  return html`<section class="story-review-notes" aria-labelledby="story-notes-title">
    <h3 id="story-notes-title">Review notes</h3>
    <p><strong>Look at</strong> ${step.region}</p>
    <blockquote>${step.clipping}</blockquote>
    <aui-decision-card summary=${step.decision} status-copy=${step.result}
      decision=${passed ? 'approved' : 'pending'} tone=${passed ? 'neutral' : 'caution'}>
    </aui-decision-card>
    <details><summary>Capture sources</summary><ul>
      ${captureSource('Before', step.pair.before, prototype)}
      ${step.pair.after ? captureSource('After', step.pair.after, prototype) : nothing}
    </ul></details>
  </section>`;
}

function mount(root: HTMLElement) {
  let collection = storyboardCollections[0]!;
  let stepIndex = 0;
  const previousSteps = new Map<string, number>();
  let comparison = initialComparison();

  function focus(id: string) {
    document.getElementById(id)?.focus();
  }

  function chooseCollection(event: Event) {
    const next = storyboardCollections.find(item => item.id === eventText(event, 'id'));
    if (!next || next === collection) return;
    collection = next;
    stepIndex = previousSteps.get(next.id) ?? 0;
    comparison = initialComparison();
    paint();
  }

  function chooseStep(index: number) {
    if (!collection.steps[index]) return;
    if (index !== stepIndex) comparison = initialComparison();
    stepIndex = index;
    previousSteps.set(collection.id, stepIndex);
    paint();
    focus('story-stage-title');
  }

  function update(next: ComparisonState) {
    comparison = next;
    paint();
  }

  function steps() {
    return html`<nav class="story-step-list" aria-labelledby="story-steps-title">
      <h2 id="story-steps-title">Storyboard</h2>
      <ol>${repeat(collection.steps, step => step.id, (step, index) => html`<li>
        <button type="button" id=${'story-step-' + index} class="storyboard-choice"
          aria-current=${stepIndex === index ? 'step' : nothing} aria-controls="story-stage"
          @click=${() => chooseStep(index)}>
          <span class="story-thumbnail">${captureImage(step.pair.after ?? step.pair.before, { alt: '' })}</span>
          <span class="story-step-label"><strong>${step.title}</strong><span>${step.result}</span></span>
        </button>
      </li>`)}</ol>
    </nav>`;
  }

  function paint() {
    const step = collection.steps[stepIndex]!;
    render(html`<div class="storyboard-collection">
      <aui-filter-bar label="Review surface" .options=${options} .selected=${collection.id}
        .showCounts=${false} @aui-filter-selected=${chooseCollection}></aui-filter-bar>
      <p class="story-provenance" role="status">${collection.provenance}</p>
      <div class="storyboard-workspace">
        ${steps()}
        <section id="story-stage" class="evidence-stage" aria-labelledby="story-stage-title">
          <div class="story-stage-heading">
            <div><h2 id="story-stage-title" tabindex="-1">${step.title}</h2><p>${collection.name} · Step ${stepIndex + 1} of ${collection.steps.length}</p></div>
            <button type="button" class="review-button" @click=${() => focus('story-step-' + stepIndex)}>Back to steps</button>
          </div>
          ${comparisonStage(step.pair, comparison, update)}
          ${reviewNotes(step, collection.id !== 'browser')}
          <div class="story-actions">
            <button type="button" class="review-button" ?disabled=${stepIndex === 0}
              @click=${() => chooseStep(stepIndex - 1)}>Previous step</button>
            <button type="button" class="review-button" ?disabled=${stepIndex + 1 === collection.steps.length}
              @click=${() => chooseStep(stepIndex + 1)}>Next step</button>
          </div>
        </section>
      </div>
    </div>`, root);
  }

  paint();
}
