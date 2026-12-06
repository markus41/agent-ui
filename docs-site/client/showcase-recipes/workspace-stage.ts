import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/split-shell/split-shell.js';
import '../../../packages/core/dist/components/tabs/tabs.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';

const records = {
  'dock-14': { title: 'West Dock handoff', summary: 'Confirm the overnight owner for two unresolved loading issues.', activity: 'Morgan logged a handoff note at 16:20.' },
  'dock-21': { title: 'North gate delivery', summary: 'Move the incoming delivery to the covered receiving bay.', activity: 'Casey updated the arrival window at 15:42.' },
} as const;
type RecordId = keyof typeof records;
type Layout = { side: 'left' | 'right'; width: number };
type Reason = 'move' | 'resize' | 'restore' | 'undo';
const tabs = [{ id: 'overview', label: 'Overview' }, { id: 'activity', label: 'Activity' }] as const;
type ActiveTab = (typeof tabs)[number]['id'];
type StageSelection = { record: RecordId; tab: ActiveTab; views: Set<string>; detail: boolean };

function required(id: string) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Workspace fixture missing ${id}`);
  return element;
}

export function mountStage() {
  const workspace = required('workspace');
  const controls = required('layout-controls');
  const output = required('layout-json');
  const status = required('layout-status');
  const narrow = matchMedia('(max-width: 740px)');
  let layout: Layout = { side: 'right', width: 300 };
  let saved = layout;
  let beforeRestore: Layout | undefined;
  const selections = new Map<string, StageSelection>();
  let active: StageSelection = { record: 'dock-14', tab: 'overview', views: new Set(), detail: false };
  let receipt = '';

  function matchesSavedLayout() {
    return layout.side === saved.side && layout.width === saved.width;
  }

  function hostState() {
    return { layout, activeRecord: active.record, activeTab: active.tab, openViews: [...active.views].sort() };
  }

  function showReceipt(message: string) {
    receipt = message;
    status.textContent = message;
  }

  function applyLayout(next: Layout, reason: Reason) {
    layout = next;
    paint();
    workspace.dispatchEvent(new CustomEvent('workspace-example-layout', {
      bubbles: true, detail: { reason, ...hostState() },
    }));
  }

  function move(target: EventTarget | null) {
    if (!(target instanceof HTMLSelectElement)) return;
    const side = target.value;
    if (side !== 'left' && side !== 'right') return;
    beforeRestore = undefined;
    const placement = narrow.matches ? (side === 'left' ? 'above the record' : 'below the record') : `to the ${side}`;
    showReceipt(`Handoff tool moved ${placement}.`);
    applyLayout({ ...layout, side }, 'move');
  }

  function resize(event: CustomEvent<{ width: number }>) {
    const { width } = event.detail;
    if (!Number.isFinite(width) || width < 240 || width > 380 || width === layout.width) return;
    beforeRestore = undefined;
    receipt = '';
    applyLayout({ ...layout, width }, 'resize');
  }

  function saveLayout() {
    saved = layout;
    beforeRestore = undefined;
    showReceipt(`Saved the ${saved.side} layout at ${saved.width} pixels.`);
    paint();
  }

  function restoreLayout() {
    if (matchesSavedLayout()) return;
    beforeRestore = layout;
    showReceipt(`Restored the ${saved.side} layout at ${saved.width} pixels.`);
    applyLayout(saved, 'restore');
  }

  function undoRestore() {
    if (!beforeRestore) return;
    const next = beforeRestore;
    beforeRestore = undefined;
    showReceipt('Restored the layout you were using before.');
    applyLayout(next, 'undo');
    document.getElementById('restore-layout')?.focus();
  }

  function openRecord(record: RecordId) {
    active.record = record;
    active.detail = true;
    workspace.dataset.workspaceView = 'detail';
    paint();
    document.getElementById('record-title')?.focus();
  }

  function backToRecords() {
    active.detail = false;
    workspace.dataset.workspaceView = 'list';
    document.getElementById(active.record)?.focus();
  }

  function selectTab(event: CustomEvent<{ id: string }>) {
    const { id } = event.detail;
    if (id !== 'overview' && id !== 'activity') return;
    active.tab = id;
    paint();
  }

  function updateView(event: Event, view: string) {
    if (!(event.currentTarget instanceof HTMLDetailsElement)) return;
    if (event.currentTarget.open) active.views.add(view);
    else active.views.delete(view);
    output.textContent = JSON.stringify(hostState(), null, 2);
  }

  function actionBar() {
    return html`<div class="layout-bar">
      <label for="tool-placement">Handoff tool</label>
      <select id="tool-placement" .value=${layout.side} @change=${(event: Event) => move(event.currentTarget)}>
        <option value="left">${narrow.matches ? 'Above the record' : 'Left pane'}</option>
        <option value="right">${narrow.matches ? 'Below the record' : 'Right pane'}</option>
      </select>
      <button type="button" @click=${saveLayout}>Save layout</button>
      <button id="restore-layout" type="button" aria-disabled=${matchesSavedLayout()} @click=${restoreLayout}>Restore layout</button>
      ${receipt ? html`<div class="receipt"><span>${receipt}</span>
        ${beforeRestore ? html`<button type="button" @click=${undoRestore}>Undo restore</button>` : nothing}</div>` : nothing}
    </div>`;
  }

  function toolPane() {
    return html`<aside class="tool-pane" slot="primary" aria-labelledby="tool-title">
      <h2 id="tool-title">Handoff tool</h2>
      <details .open=${active.views.has('shift-notes')} @toggle=${(event: Event) => updateView(event, 'shift-notes')}>
        <summary>Shift notes</summary><p>Bring unresolved loading issues to the 17:00 handoff.</p>
      </details>
      <details .open=${active.views.has('contact-sheet')} @toggle=${(event: Event) => updateView(event, 'contact-sheet')}>
        <summary>Contact sheet</summary><p>Contact the duty lead through the dispatch queue.</p>
      </details>
    </aside>`;
  }

  function recordPane() {
    const { title, summary, activity } = records[active.record];
    return html`<div class="record-pane" slot="secondary">
      <section class="record-list" aria-labelledby="records-title">
        <h2 id="records-title">Dispatch records</h2>
        ${Object.entries(records).map(([id, record]) => html`<button type="button" id=${id}
          aria-current=${id === active.record ? 'true' : nothing}
          @click=${() => { if (id === 'dock-14' || id === 'dock-21') openRecord(id); }}>${record.title}</button>`)}
      </section>
      <section class="record-detail" aria-labelledby="record-title">
        <button class="records-back" type="button" @click=${backToRecords}>Back to records</button>
        <div class="detail-heading"><h2 id="record-title" tabindex="-1">${title}</h2>
          <aui-status-pill label="In review"></aui-status-pill>
        </div>
        <aui-tabs aria-label="Dispatch record" .tabs=${tabs} .current=${active.tab}
          @aui-tab-selected=${selectTab}></aui-tabs>
        <p>${active.tab === 'overview' ? summary : activity}</p>
      </section>
    </div>`;
  }

  function paint() {
    render(actionBar(), controls);
    render(html`<aui-split-shell .primaryWidth=${layout.width} .min=${240} .max=${380}
      .handleEdge=${layout.side === 'left' ? 'leading' : 'trailing'} .handleLabel=${'Resize handoff tool'}
      @aui-split-shell-resized=${resize}>
      ${toolPane()}${recordPane()}
    </aui-split-shell>`, workspace);
    output.textContent = JSON.stringify(hostState(), null, 2);
  }

  narrow.addEventListener('change', paint);
  return (context: string, defaultRecord: RecordId) => {
    let selection = selections.get(context);
    if (!selection) {
      selection = { record: defaultRecord, tab: 'overview', views: new Set(), detail: false };
      selections.set(context, selection);
    }
    active = selection;
    workspace.dataset.workspaceView = active.detail ? 'detail' : 'list';
    paint();
  };
}
