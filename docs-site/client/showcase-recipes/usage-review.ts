import { html, nothing, render } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { CheckboxEntry } from '../../../packages/core/dist/components/checkbox/checkbox.js';
import '../../../packages/core/dist/components/change-preview/change-preview.js';
import '../../../packages/core/dist/components/filter-bar/filter-bar.js';
import { createUsageExport } from './usage-export.ts';
import { mountUsageEvidence } from './usage-evidence.ts';
import {
  applyBatch, filters, labelFor, queueState, readings, visibleUsage,
  type Operation, type UsageFilter, type UsageRow,
} from './usage-review-model.ts';
import { eventText, focusControl } from './workspace-browser.ts';

type Batch = Readonly<{ operation: Operation; rows: readonly UsageRow[] }>;
const names = { archive: 'Move to archive', delete: 'Delete' };
const evidence = document.getElementById('usage-evidence');
const review = document.getElementById('usage-review');
if (evidence) mountUsageEvidence(evidence);
if (review) mount(review);

function requestedCheck(event: Event) {
  const result = CheckboxEntry.events.CheckedChanged.detail.safeParse(event instanceof CustomEvent ? event.detail : undefined);
  return result.success ? result.data.checked : undefined;
}

function mount(root: HTMLElement) {
  let rows: readonly UsageRow[] = readings.map(reading => ({ ...reading, archived: false }));
  let filter: UsageFilter = 'all';
  let selection = new Set<string>();
  let batch: Batch | undefined;
  let status = '';
  const focus = (id: string) => focusControl(root, id);
  const exporter = createUsageExport(root, paint, focus);

  function selected() {
    return visibleUsage(rows, filter).filter(row => selection.has(row.id));
  }

  function selectionChanged(message = '') {
    batch = undefined;
    exporter.reset();
    status = message;
    paint();
  }

  function setFilter(event: Event) {
    const option = filters.find(item => item.id === eventText(event, 'id'));
    if (!option || option.id === filter) return;
    filter = option.id;
    const count = selection.size;
    selection = new Set(selected().map(row => row.id));
    const lost = count - selection.size;
    selectionChanged(lost ? lost + (lost === 1 ? ' selection cleared' : ' selections cleared') + ' outside this filter.' : '');
  }

  function selectAll(event: Event) {
    const checked = requestedCheck(event);
    if (checked === undefined) return;
    selection = new Set(checked ? visibleUsage(rows, filter).map(row => row.id) : []);
    selectionChanged();
  }

  function checkRow(row: UsageRow, event: Event) {
    const checked = requestedCheck(event);
    if (checked === undefined || !visibleUsage(rows, filter).includes(row)) return;
    if (checked) selection.add(row.id);
    else selection.delete(row.id);
    selectionChanged();
  }

  function clear() {
    selection.clear();
    selectionChanged('Selection cleared.');
    root.querySelector('#usage-select-all')?.shadowRoot?.querySelector<HTMLInputElement>('input')?.focus();
  }

  function propose(operation: Operation) {
    const current = selected();
    if (!current.length || operation === 'archive' && current.some(row => row.archived)) return;
    exporter.reset();
    batch = { operation, rows: current };
    paint();
    focus('usage-change-title');
  }

  function cancelBatch() {
    const operation = batch?.operation;
    batch = undefined;
    paint();
    if (operation) focus('usage-action-' + operation);
  }

  function confirmBatch() {
    if (!batch) return;
    const { operation, rows: chosen } = batch;
    const ids = new Set(chosen.map(row => row.id));
    rows = applyBatch(rows, operation, ids);
    status = chosen.length + (chosen.length === 1 ? ' sample record ' : ' sample records ')
      + (operation === 'archive' ? 'moved to Archive.' : 'deleted.');
    batch = undefined;
    selection.clear();
    paint();
    focus('usage-feedback');
  }

  function preview(current: Batch) {
    const action = names[current.operation];
    const destination = current.operation === 'archive' ? 'Archived' : 'Removed';
    const hunks = current.rows.map(row => ({
      key: row.id, label: labelFor(row),
      before: queueState(row), after: destination,
    }));
    return html`<section class="usage-panel" aria-labelledby="usage-change-title">
      <h3 id="usage-change-title" tabindex="-1">${action} ${current.rows.length} ${current.rows.length === 1 ? 'record' : 'records'}</h3>
      <p>This changes the sample review queue for this tab.</p>
      <aui-change-preview label="Affected sample records" mode="text" disabled .hunks=${hunks}></aui-change-preview>
      <div class="workday-actions">
        <button type="button" @click=${cancelBatch}>Cancel</button>
        <button type="button" class="primary" @click=${confirmBatch}>
          ${current.operation === 'archive' ? 'Confirm move' : 'Confirm delete'}
        </button>
      </div>
    </section>`;
  }

  function toolbar(visible: readonly UsageRow[]) {
    const count = selection.size;
    const any = count > 0;
    return html`<div class="usage-toolbar">
      <aui-checkbox id="usage-select-all" label="Select all visible" .checked=${any && count === visible.length}
        .indeterminate=${any && count < visible.length} .disabled=${!visible.length} @aui-checked-changed=${selectAll}></aui-checkbox>
      <p role="status">${count} of ${visible.length} shown selected</p>
      <div class="workday-actions">
        <button type="button" ?disabled=${!any} @click=${clear}>Clear selection</button>
        <button type="button" id="usage-action-archive" ?disabled=${!any || filter === 'archived'} @click=${() => propose('archive')}>Move to archive</button>
        <button type="button" id="usage-action-delete" ?disabled=${!any} @click=${() => propose('delete')}>Delete</button>
        <button type="button" id="usage-export-open" ?disabled=${!visible.length}
          @click=${() => { batch = undefined; exporter.open({ rows: any ? selected() : visible, filter, selected: any }); }}>
          ${any ? 'Export selected' : 'Export visible'}
        </button>
      </div>
    </div>`;
  }

  function recordList(visible: readonly UsageRow[]) {
    return visible.length ? html`<ul class="usage-records" aria-label="Usage readings">${repeat(visible, row => row.id, row => html`<li>
      <aui-checkbox label=${labelFor(row)} .checked=${selection.has(row.id)}
        @aui-checked-changed=${(event: Event) => checkRow(row, event)}></aui-checkbox>
      <p><strong>${row.runs} runs</strong> · ${row.note}</p>
    </li>`)}</ul>` : html`<p>No records match this filter.</p>`;
  }

  function paint() {
    const visible = visibleUsage(rows, filter);
    render(html`<section class="usage-queue" aria-labelledby="usage-queue-title">
      <h2 id="usage-queue-title">Usage review queue</h2>
      <aui-filter-bar label="Reading filter" .options=${filters} .showCounts=${false} .selected=${filter}
        @aui-filter-selected=${setFilter}></aui-filter-bar>
      ${toolbar(visible)}
      <p class="usage-feedback" role="status" id="usage-feedback" tabindex="-1">${status}</p>
      ${batch ? preview(batch) : nothing}
      ${exporter.view()}
      ${recordList(visible)}
    </section>`, root);
  }

  paint();
}
