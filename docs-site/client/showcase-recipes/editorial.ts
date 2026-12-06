import { html, nothing, render } from 'lit';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/channel-message-preview/channel-message-preview.js';
import '../../../packages/core/dist/components/filter-bar/filter-bar.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import { editorialPreview, editorialSource } from '../../../examples/mcp-workspace/editorial-views.mjs';
import { channels, editorialKey, editorialProblems, makeDraft, prepareSchedule, scheduleOptions,
  type EditorialChannelId, type EditorialDraft, type Published, type Scheduled } from './editorial-model.ts';
import { eventText, focusControl } from './workspace-browser.ts';

const stages = [
  { id: 'all', label: 'All' }, { id: 'draft', label: 'Drafts' }, { id: 'review', label: 'Reviewed' },
  { id: 'scheduled', label: 'Scheduled' }, { id: 'published', label: 'Published' },
] as const;
type Stage = (typeof stages)[number]['id'];
type QueueRow = Readonly<{ draft: EditorialDraft; stage: Exclude<Stage, 'all'>; scheduledAt?: string; receiptId?: string }>;

const displayTime = (value: string) => scheduleOptions.find(option => option.value === value)?.label ?? value;

function queueRow(row: QueueRow, advance: (key: string) => void) {
  const { draft, stage, scheduledAt, receiptId } = row;
  const channel = channels.find(item => item.id === draft.channelId);
  const key = editorialKey(draft);
  const title = channel?.title + ' · Revision ' + draft.revision;
  return html`<li id=${receiptId ?? key} tabindex="-1">
    <div class="editorial-record">
      <strong>${title}</strong>
      <aui-status-pill label=${stage === 'draft' ? 'Draft' : stages.find(item => item.id === stage)?.label ?? stage}
        tone=${stage === 'published' ? 'success' : 'neutral'}></aui-status-pill>
    </div>
    <p>${draft.body}</p>
    <div class="editorial-record">
      ${scheduledAt ? html`<time datetime=${scheduledAt}>${displayTime(scheduledAt)}</time>` : nothing}
      ${stage === 'scheduled' ? html`<button @click=${() => advance(key)}>Run sample publication</button>` : nothing}
      ${receiptId ? html`<a href=${'#' + receiptId}>Publication receipt</a>
        <a href=${draft.link} target="_blank" rel="noopener">Original source (new tab)</a>` : nothing}
    </div>
    ${receiptId ? html`<p class="muted">Receipt ${receiptId}</p>` : nothing}
  </li>`;
}

function mount(root: HTMLElement) {
  const drafts = new Map<EditorialChannelId, EditorialDraft>(channels.map(channel => [channel.id, makeDraft(channel)]));
  const reviewed = new Map<EditorialChannelId, EditorialDraft>();
  const scheduled = new Map<string, Scheduled>();
  const published = new Map<string, Published>();
  let selected = channels[0];
  let filter: Stage = 'all';
  let time = scheduleOptions[0].value;
  let feedback = '';

  function selectChannel(event: Event) {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    const value = event.currentTarget.value;
    const channel = channels.find(item => item.id === value);
    if (!channel) return;
    selected = channel;
    feedback = '';
    paint();
  }

  function update(field: 'body' | 'link' | 'attachment', event: Event) {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) return;
    const draft = drafts.get(selected.id);
    if (!draft) return;
    const value = input instanceof HTMLInputElement && field === 'attachment' ? input.checked : input.value;
    const oldRevision = reviewed.get(selected.id)?.revision;
    const revision = oldRevision === draft.revision ? draft.revision + 1 : draft.revision;
    drafts.set(selected.id, { ...draft, [field]: value, revision });
    feedback = '';
    paint();
  }

  function approve(event: SubmitEvent) {
    event.preventDefault();
    const draft = drafts.get(selected.id);
    if (!draft || editorialProblems(draft, selected).length) return;
    reviewed.set(selected.id, { ...draft, link: draft.link.trim() });
    feedback = 'Revision ' + draft.revision + ' reviewed. Choose a publication time.';
    paint();
  }

  function queue() {
    const draft = drafts.get(selected.id);
    if (!draft) return;
    const result = prepareSchedule(draft, time, reviewed.get(selected.id)?.revision);
    if (!result) return;
    const previous = published.get(result.key) ?? scheduled.get(result.key);
    if (previous) {
      feedback = 'Revision ' + draft.revision + ' already has a publication at ' + displayTime(previous.scheduledAt) + '.';
    } else {
      scheduled.set(result.key, result);
      feedback = 'Scheduled revision ' + draft.revision + ' for ' + displayTime(time) + '.';
    }
    filter = 'all';
    paint();
  }

  function advance(key: string) {
    const next = scheduled.get(key);
    if (!next || published.has(key)) return;
    const receiptId = 'published-' + key;
    published.set(key, { ...next, receiptId });
    scheduled.delete(key);
    filter = 'published';
    feedback = 'Published revision ' + next.draft.revision + ' in the sample host.';
    paint();
    focusControl(root, receiptId);
  }

  function queueRows(): QueueRow[] {
    const result: QueueRow[] = [];
    for (const draft of drafts.values()) {
      if (draft.revision !== reviewed.get(draft.channelId)?.revision) result.push({ draft, stage: 'draft' });
    }
    for (const draft of reviewed.values()) {
      const key = editorialKey(draft);
      if (!scheduled.has(key) && !published.has(key)) result.push({ draft, stage: 'review' });
    }
    for (const item of scheduled.values()) result.push({ ...item, stage: 'scheduled' });
    for (const item of published.values()) result.push({ ...item, stage: 'published' });
    return result;
  }

  function paint() {
    const draft = drafts.get(selected.id);
    if (!draft) return;
    const problems = editorialProblems(draft, selected);
    const accepted = reviewed.get(selected.id);
    const isReviewed = accepted?.revision === draft.revision;
    const rows = queueRows();
    const filtered = rows.filter(row => filter === 'all' || row.stage === filter);
    const props = editorialPreview(selected, draft.body, draft.link.trim(), draft.attachment);

    render(html`
      <section class="editorial-source" aria-labelledby="source">
        <h2 id="source">${editorialSource.title}</h2>
        <p>${editorialSource.summary}</p>
        <a href=${editorialSource.link} target="_blank" rel="noopener">Open the source meeting (new tab)</a>
      </section>
      <section class="editorial-composer" aria-labelledby="draft-title">
        <form class="editorial-form" id="editorial-form" @submit=${approve}>
          <h2 id="draft-title">Draft revision ${draft.revision}</h2>
          <label>Destination
            <select .value=${live(selected.id)} @change=${selectChannel}>
              ${channels.map(channel => html`<option value=${channel.id}>${channel.title}</option>`)}
            </select>
          </label>
          <label for="editorial-message">Message</label>
          <textarea id="editorial-message" rows="4" .value=${live(draft.body)} aria-describedby="editorial-count"
            @input=${(event: Event) => update('body', event)}></textarea>
          <p id="editorial-count" class="muted">${Array.from(draft.body).length} of ${selected.limit} characters</p>
          <label>Source link
            <input type="text" .value=${live(draft.link)} @input=${(event: Event) => update('link', event)}>
          </label>
          <label class="editorial-attachment">
            <input type="checkbox" .checked=${live(draft.attachment)} @change=${(event: Event) => update('attachment', event)}>
            Attach west-ramp.jpg
          </label>
          <p class="muted">${selected.rule}</p>
          <div aria-live="polite">${problems.length ? html`<ul class="editorial-problems">${problems.map(issue => html`<li>${issue}</li>`)}</ul>` : nothing}</div>
          ${accepted && !isReviewed ? html`<p class="muted">Revision ${accepted.revision} remains reviewed while you edit revision ${draft.revision}.</p>` : nothing}
        </form>
        <div class="editorial-result">
          <h2>Channel preview</h2>
          <aui-channel-message-preview class="editorial-preview" destination-kind="channel" team-name=${props.teamName}
            channel-name=${props.channelName} author-name=${props.authorName}
            .segments=${props.segments} .attachments=${props.attachments} disabled></aui-channel-message-preview>
          <button type="submit" form="editorial-form" class="primary" aria-disabled=${problems.length > 0 || isReviewed}>
            ${isReviewed ? 'Revision reviewed' : 'Approve revision'}
          </button>
          <div class="editorial-schedule">
            <label>Publication time
              <select .value=${live(time)} @change=${(event: Event) => {
                if (event.currentTarget instanceof HTMLSelectElement) time = event.currentTarget.value;
              }}>
                ${scheduleOptions.map(option => html`<option value=${option.value}>${option.label}</option>`)}
              </select>
            </label>
            <button type="button" aria-disabled=${!isReviewed} @click=${queue}>Schedule reviewed revision</button>
            ${!isReviewed ? html`<p class="muted">Approve this revision before scheduling.</p>` : nothing}
          </div>
          <p class="editorial-feedback" role="status">${feedback}</p>
        </div>
      </section>
      <section class="editorial-queue" aria-labelledby="publication-queue-title">
        <h2 id="publication-queue-title">Publication queue</h2>
        <aui-filter-bar label="Publication status" selected=${filter}
          .options=${stages.map(stage => ({ ...stage, count: rows.filter(row => stage.id === 'all' || row.stage === stage.id).length }))}
          @aui-filter-selected=${(event: Event) => {
            const next = stages.find(stage => stage.id === eventText(event, 'id'));
            if (!next) return;
            filter = next.id;
            paint();
          }}></aui-filter-bar>
        ${filtered.length ? html`<ol>${repeat(filtered, row => editorialKey(row.draft), row => queueRow(row, advance))}</ol>`
          : html`<p class="muted">No revisions in this view.</p>`}
      </section>`, root);
  }

  paint();
}

const root = document.getElementById('editorial-queue');
if (root) mount(root);
