import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/action-card/action-card.js';
import '../../../packages/core/dist/components/stat-tile/stat-tile.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import {
  approveAssembly, filePreview, initialDraft, planAssembly, services,
  type Delivery, type Draft, type Plan, type Receipt,
} from './plan.ts';

type State = { phase: 'edit'; draft: Draft } | { phase: 'review'; plan: Plan } | { phase: 'result'; receipt: Receipt };

const deliveryOptions: readonly Delivery[] = ['queue', 'alerts'];
const steps = [
  { phase: 'edit', label: 'Choose services' },
  { phase: 'review', label: 'Review composition' },
  { phase: 'result', label: 'Planned outputs' },
] as const;

function flow(phase: State['phase']) {
  return html`<ol class="steps" aria-label="Assembly steps">
    ${steps.map(({ phase: id, label }, index) => html`<li aria-current=${phase === id ? 'step' : 'false'}>
      <span aria-hidden="true">${index + 1}</span>${label}</li>`)}
  </ol>`;
}

function editForm(draft: Draft, update: (draft: Draft) => void, review: () => void) {
  return html`<section class="panel stage" aria-labelledby="stage-title">
    <h2 id="stage-title" tabindex="-1">Choose services</h2>
    <form @submit=${(event: SubmitEvent) => { event.preventDefault(); review(); }}>
      <label class="field">Workspace name
        <input name="workspace" .value=${draft.title} maxlength="75"
          @input=${(event: Event) => update({ ...draft, title: inputValue(event) })}>
      </label>
      <fieldset>
        <legend>How should dispatch updates reach the team?</legend>
        ${deliveryOptions.map(id => html`<label class="service-choice">
          <input type="radio" name="delivery" value=${id} .checked=${draft.delivery === id}
            @change=${() => update({ ...draft, delivery: id })}>
          <span><strong>${services[id].label}</strong><span>${services[id].detail}</span></span>
          ${id === 'queue' ? html`<aui-status-pill label="Suggested"></aui-status-pill>` : nothing}
        </label>`)}
      </fieldset>
      ${draft.delivery === 'alerts' ? html`<label class="field">Sample channel
        <select name="destination" aria-describedby="channel-help"
          @change=${(event: Event) => update({ ...draft, destination: inputValue(event) })}>
          <option value="" .selected=${draft.destination === ''}>Choose a channel</option>
          <option value="dock-ops" .selected=${draft.destination === 'dock-ops'}>Dock operations</option>
          <option value="night-watch" .selected=${draft.destination === 'night-watch'}>Night watch</option>
        </select>
        <span id="channel-help">A sample channel is required before approval.</span>
      </label>` : nothing}
      <button class="primary" type="submit">Review composition</button>
    </form>
  </section>`;
}

function inputValue(event: Event) {
  const field = event.currentTarget;
  return field instanceof HTMLInputElement || field instanceof HTMLSelectElement ? field.value : '';
}

function dependencies(plan: Plan) {
  return html`<aside class="panel context" aria-labelledby="dependency-title">
    <h2 id="dependency-title">Dependencies</h2>
    <p>Required services follow the current selection.</p>
    <figure class="dependency-diagram" aria-hidden="true">
      ${plan.dependencies.map(({ from, to }) => html`<div class="dependency-edge">
        <span>${services[from].label}</span><span class="arrow">→</span><span>${services[to].label}</span>
      </div>`)}
    </figure>
    <details class="outline">
      <summary>Dependency outline</summary>
      <ul>${plan.dependencies.map(({ from, to }) => html`<li><strong>${services[from].label}</strong> requires ${services[to].label}.</li>`)}</ul>
    </details>
    <aui-stat-tile label="Planned files" .value=${plan.files.length} caption="From the current composition"></aui-stat-tile>
  </aside>`;
}

function serviceList(ids: Plan['direct']) {
  return html`<ul class="service-list">${ids.map(id => html`<li>
    <strong>${services[id].label}</strong><span>${services[id].detail}</span>
  </li>`)}</ul>`;
}

function reviewStage(plan: Plan, modify: () => void, approve: () => void) {
  const blocked = plan.blockers.length > 0;
  return html`<section class="panel stage" aria-labelledby="stage-title">
    <h2 id="stage-title" tabindex="-1">Review composition</h2>
    <p class="workspace-label">${plan.draft.title}</p>
    <div class="review-lists">
      <section><h3>Selected services</h3>${serviceList(plan.direct)}</section>
      <section><h3>Required services</h3>${serviceList(plan.required)}</section>
    </div>
    ${blocked ? html`<div class="validation" role="status">
      <h3>Resolve before approving</h3>
      <ul>${plan.blockers.map(blocker => html`<li>${blocker}</li>`)}</ul>
    </div>` : html`<p class="validation" role="status">Composition is ready for approval.</p>`}
    <aui-action-card phase="offered" tone="neutral" summary="Approve this composition">
      <p>Approval records the selected services and planned files for this simulation.</p>
      <div slot="actions" class="actions">
        <button type="button" @click=${modify}>Modify selection</button>
        <button type="button" class="primary" ?disabled=${blocked} @click=${approve}>Approve plan</button>
      </div>
    </aui-action-card>
  </section>`;
}

function resultStage(receipt: Receipt, openFile: (event: Event, path: string) => void, reset: () => void) {
  const { plan } = receipt;
  return html`<section class="panel stage result" aria-labelledby="stage-title">
    <h2 id="stage-title" tabindex="-1">Planned outputs</h2>
    <div class="receipt"><aui-status-pill label="Approved in simulation"></aui-status-pill>
      <strong>Execution: Not run</strong></div>
    <p>${plan.draft.title} · ${plan.direct.length} selected services · ${plan.required.length} required services</p>
    <details open class="file-tree"><summary>src <span>${plan.files.length} planned files</span></summary>
      <ul>${plan.files.map(path => html`<li><button type="button" aria-haspopup="dialog"
        @click=${(event: Event) => openFile(event, path)}><code>${path.replace('src/', '')}</code><span>Preview</span></button></li>`)}</ul>
    </details>
    <button type="button" @click=${reset}>Start another plan</button>
  </section>`;
}

function mountPlanner(root: HTMLElement, drawer: HTMLDialogElement, code: HTMLElement, name: HTMLElement) {
  let state: State = { phase: 'edit', draft: initialDraft };
  let fileInvoker: HTMLButtonElement | undefined;
  drawer.addEventListener('close', () => {
    fileInvoker?.focus();
    fileInvoker = undefined;
  });
  const transition = (next: State) => {
    state = next;
    paint();
    root.querySelector<HTMLElement>('#stage-title')?.focus();
  };
  const changeDraft = (draft: Draft) => {
    state = { phase: 'edit', draft };
    paint();
  };
  const review = () => {
    if (state.phase === 'edit') transition({ phase: 'review', plan: planAssembly(state.draft) });
  };
  const modify = () => {
    if (state.phase === 'review') transition({ phase: 'edit', draft: state.plan.draft });
  };
  const approve = () => {
    if (state.phase !== 'review') return;
    const receipt = approveAssembly(state.plan);
    if (!receipt) return;
    transition({ phase: 'result', receipt });
    root.dispatchEvent(new CustomEvent('assembly-example-approved', {
      detail: structuredClone(receipt), bubbles: true,
    }));
  };
  const openFile = (event: Event, path: string) => {
    if (state.phase !== 'result' || !(event.currentTarget instanceof HTMLButtonElement)) return;
    fileInvoker = event.currentTarget;
    name.textContent = path;
    code.textContent = filePreview(state.receipt.plan, path);
    drawer.showModal();
  };
  const reset = () => transition({ phase: 'edit', draft: initialDraft });

  function paint() {
    const plan = state.phase === 'edit' ? planAssembly(state.draft)
      : state.phase === 'review' ? state.plan : state.receipt.plan;
    render(html`${flow(state.phase)}<div class="layout">
      ${state.phase === 'edit' ? editForm(state.draft, changeDraft, review)
        : state.phase === 'review' ? reviewStage(state.plan, modify, approve)
          : resultStage(state.receipt, openFile, reset)}
      ${dependencies(plan)}
    </div>`, root);
  }
  paint();
}

const root = document.querySelector<HTMLElement>('#assembly');
const drawer = document.querySelector<HTMLDialogElement>('#artifact-drawer');
const drawerName = document.querySelector<HTMLElement>('#artifact-name');
const drawerCode = document.querySelector<HTMLElement>('#artifact-code');
if (root && drawer && drawerName && drawerCode) mountPlanner(root, drawer, drawerCode, drawerName);
