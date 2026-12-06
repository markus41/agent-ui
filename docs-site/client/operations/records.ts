import { html, nothing, render } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import { decideSave, initialRecords, recordFilters, recordStates, type RecordChanges, type RecordEntry, type SaveResult } from './record-fixtures.js';
import { metric } from './record-metric.js';
import { backButton, focusDetail, mountPoint, restoreListFocus } from './view.js';

type Edit = Pick<RecordEntry, 'state' | 'note'>;
type Status = RecordEntry['state'];
type Filter = (typeof recordFilters)[number];
type SortKey = 'name' | 'state';
type Sort = { column: SortKey; direction: 'ascending' | 'descending' };
const root = mountPoint();
const records = initialRecords.map(record => ({ ...record }));
let filter: Filter = 'All';
let sort: Sort = { column: 'name', direction: 'ascending' };
let selected: RecordEntry | undefined;
let detailOpen = false;
let edit: Edit | undefined;
let feedback: SaveResult | undefined;

function setFilter(event: Event) {
  if (!(event.target instanceof HTMLSelectElement)) return;
  const value = event.target.value;
  const next = recordFilters.find(option => option === value);
  if (!next) return;
  filter = next;
  detailOpen = false;
  draw();
}

function sortBy(column: SortKey) {
  const direction = sort.column === column && sort.direction === 'ascending' ? 'descending' : 'ascending';
  sort = { column, direction };
  draw();
}

function openRecord(record: RecordEntry) {
  if (selected !== record) {
    edit = undefined;
    feedback = undefined;
  }
  selected = record;
  detailOpen = true;
  draw();
  focusDetail(root);
}

function returnToRecords() {
  if (!selected) return;
  detailOpen = false;
  draw();
  restoreListFocus(root, selected.id);
}

function sortHeader(column: SortKey, label: string) {
  const direction = sort.column === column ? sort.direction : nothing;
  return html`<th scope="col" aria-sort=${direction}>
    <button type="button" @click=${() => sortBy(column)} aria-label=${`Sort by ${label.toLowerCase()}`}>
      ${label}${direction === nothing ? '' : html` <small>${direction}</small>`}
    </button>
  </th>`;
}

function recordList() {
  const visible = records.filter(record => filter === 'All' || record.area === filter);
  const factor = sort.direction === 'ascending' ? 1 : -1;
  visible.sort((left, right) => factor * left[sort.column].localeCompare(right[sort.column], 'en'));
  return html`<section class="list-pane" aria-labelledby="record-list">
    <h2 id="record-list">Equipment records</h2>
    <p><a href="../../usage-review/">Trace and export sample usage</a></p>
    <div class="toolbar">
      <label for="list-filter">Area</label>
      <select id="list-filter" .value=${filter} @change=${setFilter}>
        ${recordFilters.map(option => html`<option value=${option} ?selected=${option === filter}>${option}</option>`)}
      </select>
      <span role="status" class="muted">${visible.length} of ${records.length} records</span>
    </div>
    <div class="table-scroll" role="region" aria-label="Scrollable equipment table" tabindex="0">
      <table aria-label="Equipment records">
        <thead><tr>${sortHeader('name', 'Record')}<th scope="col">Area</th>${sortHeader('state', 'Status')}</tr></thead>
        <tbody>${repeat(visible, record => record.id, record => html`<tr ?data-selected=${selected === record}>
          <td><button type="button" data-open=${record.id} aria-current=${selected === record ? 'true' : 'false'}
            @click=${() => openRecord(record)}>${record.name}</button></td>
          <td>${record.area}</td><td>${record.state}</td>
        </tr>`)}</tbody>
      </table>
    </div>
  </section>`;
}

function startEdit(record: RecordEntry) {
  edit = { state: record.state, note: record.note };
  feedback = undefined;
  draw();
  root.querySelector<HTMLElement>('#record-state')?.focus();
}

function finishEdit() {
  edit = undefined;
  draw();
  root.querySelector<HTMLElement>('#edit-record')?.focus();
}

function isAvailableState(value: string): value is Exclude<Status, 'Archived'> {
  return value !== 'Archived' && recordStates.some(option => option === value);
}

function changedFields(record: RecordEntry, draft: Edit) {
  const changes: RecordChanges = {};
  if (draft.state !== record.state && isAvailableState(draft.state)) changes.state = draft.state;
  if (draft.note !== record.note) changes.note = draft.note;
  return changes;
}

function saveRecord(record: RecordEntry, draft: Edit, event: SubmitEvent) {
  event.preventDefault();
  if (!isAvailableState(draft.state)) return;
  const changes = changedFields(record, draft);
  if (!Object.keys(changes).length) return;
  const request = Object.freeze({ id: record.id, changes: Object.freeze(changes) });
  root.dispatchEvent(new CustomEvent('aui-showcase-record-save-requested', { bubbles: true, detail: request }));
  feedback = decideSave(record, changes);
  if (feedback.kind === 'rejected') {
    draw();
    root.querySelector<HTMLElement>('#record-state')?.focus();
    return;
  }
  Object.assign(record, changes);
  finishEdit();
}

function updateState(event: Event, draft: Edit) {
  if (!(event.target instanceof HTMLSelectElement) || !isAvailableState(event.target.value)) return;
  draft.state = event.target.value;
  feedback = undefined;
  draw();
}

function updateNote(event: Event, draft: Edit) {
  if (!(event.target instanceof HTMLTextAreaElement)) return;
  draft.note = event.target.value;
  feedback = undefined;
  draw();
}

function editor(record: RecordEntry, draft: Edit) {
  const changed = Object.keys(changedFields(record, draft)).length > 0;
  return html`<form class="stack" @submit=${(event: SubmitEvent) => saveRecord(record, draft, event)}>
    <div class="field">
      <label for="record-state">Status</label>
      <select id="record-state" .value=${draft.state} aria-describedby="record-edit-help save-feedback"
        @change=${(event: Event) => updateState(event, draft)}>
        ${recordStates.map(option => html`<option value=${option} ?selected=${option === draft.state}
          ?disabled=${option === 'Archived'}>${option}</option>`)}
      </select>
      <p class="muted" id="record-edit-help">Archiving requires an administrator.</p>
    </div>
    <div class="field">
      <label for="record-note">Review note</label>
      <textarea id="record-note" rows="3" .value=${draft.note} @input=${(event: Event) => updateNote(event, draft)}></textarea>
    </div>
    <div class="toolbar">
      <button type="submit" class="primary" aria-disabled=${String(!changed)}>Save changes</button>
      <button type="button" @click=${() => { feedback = undefined; finishEdit(); }}>Cancel edit</button>
    </div>
  </form>`;
}

function savedFields(record: RecordEntry) {
  return html`<dl class="facts">
    <div><dt>Status</dt><dd>${record.state}</dd></div>
    <div><dt>Review note</dt><dd class="message">${record.note || 'No review note'}</dd></div>
  </dl>
  <div class="toolbar"><button type="button" id="edit-record" @click=${() => startEdit(record)}>Edit record</button></div>`;
}

function detail(record: RecordEntry) {
  const result = feedback?.kind === 'rejected' ? feedback.reason : feedback?.kind === 'saved' ? 'Saved in the fixture host.' : '';
  return html`
    ${backButton('Back to records', returnToRecords)}
    <div class="stack">
      <h2 id="detail-heading" tabindex="-1">${record.name}</h2>
      <p class="muted">${record.area} · ${record.id}</p>
    </div>
    ${metric(record)}
    <section class="section" aria-labelledby="fields-heading">
      <h3 id="fields-heading">Record fields</h3>
      ${edit ? editor(record, edit) : savedFields(record)}
      <p id="save-feedback" class=${feedback?.kind === 'rejected' ? 'status error' : 'status'} role="status">${result}</p>
    </section>`;
}

function draw() {
  render(html`<div class="workspace" data-view=${detailOpen ? 'detail' : 'list'}>
    ${recordList()}
    <section class="detail-pane" aria-label="Equipment record">
      ${selected && detailOpen ? keyed(selected.id, detail(selected)) : html`<p class="muted">Choose an equipment record to review its readings and details.</p>`}
    </section>
  </div>`, root);
}

draw();
