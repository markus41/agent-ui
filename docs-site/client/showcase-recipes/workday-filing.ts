import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/collision-resolver/collision-resolver.js';
import { DestinationBatchPickerEntry, type DestinationBatchItem } from '../../../packages/core/dist/components/destination-batch-picker/destination-batch-picker.js';
import { FilingDestinationEntry, type FilingNameStatus } from '../../../packages/core/dist/components/filing-destination/filing-destination.js';
import '../../../packages/core/dist/components/output-tray/output-tray.js';
import { workdayFolders, workdayUnfiledEvidence } from '../../../examples/mcp-workspace/workday-views.mjs';
import { eventText } from './workspace-browser.ts';

const folders: readonly { key: string; title: string; detail: string }[] = workdayFolders;
const locations = folders.map(folder => ({ key: folder.key, label: folder.title, kind: 'folder' }));
const initial: readonly DestinationBatchItem[] = workdayUnfiledEvidence;
const requested = (event: Event): unknown => event instanceof CustomEvent ? event.detail : undefined;
const folderFor = (key: string) => folders.find(folder => folder.key === key);
const safeName = (value: string) => value.trim().length > 0 && value.trim().length <= 120 && !/[/\\]/.test(value);
const suggestedFolder = (item: DestinationBatchItem) => item.key === 'checklist' ? 'inspections' : 'shift';

function mount(root: HTMLElement) {
  let queue = initial;
  let accepted: string[] = [];
  let destination = 'shift';
  let remaining: string[] = [];
  let name = '';
  let rename = false;
  let message = '';
  const filed: string[] = [];
  const existing = new Set(['shift/West Dock note.txt']);

  const current = () => queue.find(item => item.key === remaining[0]);
  const status = (): FilingNameStatus => safeName(name)
    ? existing.has(destination + '/' + name.trim()) ? 'exists' : 'available' : 'unchecked';
  const alternative = () => name.trim().replace(/\.txt$/i, '') + ' (reviewed).txt';

  function setDestination(key: string) {
    if (!folderFor(key)) return;
    destination = key;
    rename = false;
    paint();
  }

  function start(items: string[]) {
    remaining = items.filter(key => queue.some(item => item.key === key));
    name = current()?.title ?? '';
    rename = false;
    message = '';
    paint();
    root.querySelector<HTMLElement>('#workday-file-title')?.focus();
  }

  function openItem(event: Event) {
    const item = queue.find(candidate => candidate.key === eventText(event, 'key'));
    if (!item) return;
    destination = suggestedFolder(item);
    start([item.key]);
  }

  function startBatch(event: Event) {
    const result = DestinationBatchPickerEntry.events.ActionRequested.detail.safeParse(requested(event));
    if (!result.success || result.data.selectedItemCount !== accepted.length || result.data.destinationKey !== destination) return;
    start(accepted);
  }

  function chooseItem(event: Event) {
    const result = DestinationBatchPickerEntry.events.ItemSelectionRequested.detail.safeParse(requested(event));
    if (!result.success) return;
    const { itemKey, included } = result.data;
    if (!queue.some(item => item.key === itemKey)) return;
    const entries = new Set(accepted);
    if (included) entries.add(itemKey);
    else entries.delete(itemKey);
    accepted = [...entries];
    paint();
  }

  function setMode(event: Event) {
    if (eventText(event, 'mode') === 'all') accepted = queue.map(item => item.key);
    if (eventText(event, 'mode') === 'review') accepted = [];
    paint();
  }

  function dismiss() {
    remaining = [];
    paint();
    root.querySelector<HTMLElement>('#workday-queue-title')?.focus();
  }

  function confirm(event: Event) {
    const result = FilingDestinationEntry.events.Confirm.detail.safeParse(requested(event));
    const item = current();
    if (!result.success || !item || !safeName(name)) return;
    const finalName = rename ? alternative() : name.trim();
    if (result.data.name.trim() !== finalName || result.data.locationKey !== destination) return;
    const path = destination + '/' + finalName;
    if (existing.has(path)) {
      message = 'This name is already used at the destination. Choose another name.';
      paint();
      return;
    }
    existing.add(path);
    filed.push(folderFor(destination)?.title + ' / ' + finalName);
    queue = queue.filter(candidate => candidate.key !== item.key);
    accepted = accepted.filter(key => key !== item.key);
    remaining = remaining.slice(1);
    name = current()?.title ?? '';
    rename = false;
    message = 'Filed ' + finalName + ' in ' + folderFor(destination)?.title + '.';
    paint();
    root.querySelector<HTMLElement>('#workday-file-receipt')?.focus();
  }

  function changeName(event: Event) {
    name = eventText(event, 'name');
    rename = false;
    paint();
  }

  function keepBoth() {
    if (status() !== 'exists') return;
    rename = true;
    paint();
  }

  function filingForm(item: DestinationBatchItem) {
    return html`<section aria-labelledby="workday-file-title" class="workday-filing-form">
      <h2 id="workday-file-title" tabindex="-1">Review ${item.title}</h2>
      <p>${item.detail}. Filing changes the sample queue only.</p>
      ${status() === 'exists' ? html`<aui-collision-resolver .collisionKey=${destination + ':' + name}
        .itemName=${name} classification="filename-collision"
        .evidence=${[{ kind: 'same-name', strength: 'proven', detail: 'That name is present in the chosen sample folder.' }]}>
        <button slot="resolution-separately-named-copy" type="button" @click=${keepBoth}>Use a separate name</button>
      </aui-collision-resolver>` : nothing}
      <aui-filing-destination label="Review the actual filing destination" .locations=${locations}
        .locationKey=${destination} .name=${name} .nameStatus=${status()} .suggestedName=${alternative()}
        .conflictResolution=${rename ? 'rename' : ''} confirm-label="File sample document"
        @aui-filing-destination-location-select-requested=${(event: Event) => setDestination(eventText(event, 'locationKey'))}
        @aui-filing-destination-name-change-requested=${changeName}
        @aui-filing-destination-conflict-choice-requested=${keepBoth}
        @aui-filing-destination-confirm-requested=${confirm}></aui-filing-destination>
      <button type="button" @click=${dismiss}>Return to filing queue</button>
    </section>`;
  }

  function paint() {
    const item = current();
    render(html`
      <h2 id="workday-queue-title" tabindex="-1">${queue.length ? 'Waiting to be filed' : 'All sample evidence filed'}</h2>
      <p id="workday-file-receipt" role="status" tabindex="-1">${message}</p>
      ${queue.length ? html`<aui-output-tray label="Unfiled evidence" .items=${queue.map(file => ({
        key: file.key, title: file.title, artifactType: 'Text', note: file.detail,
      }))} @aui-output-item-open-requested=${openItem}></aui-output-tray>` : nothing}
      ${item ? filingForm(item) : queue.length ? html`
        <aui-destination-batch-picker label="Pick evidence to review" .destinations=${folders}
          .destinationKey=${destination} .items=${queue} .selectedKeys=${accepted}
          .selectedItemCount=${accepted.length} .totalItemCount=${queue.length}
          .selectionMode=${accepted.length === queue.length ? 'all' : 'review'} action-label="Review selected evidence"
          @aui-destination-requested=${(event: Event) => setDestination(eventText(event, 'destinationKey'))}
          @aui-batch-selection-mode-requested=${setMode} @aui-batch-item-selection-requested=${chooseItem}
          @aui-batch-action-requested=${startBatch}></aui-destination-batch-picker>` : nothing}
      ${filed.length ? html`<section aria-labelledby="workday-filed-title" class="workday-filing-form">
        <h2 id="workday-filed-title">Filed in this session</h2><ul>${filed.map(path => html`<li>${path}</li>`)}</ul>
      </section>` : nothing}`, root);
  }

  paint();
}

const root = document.getElementById('dispatch-filing');
if (root) mount(root);
