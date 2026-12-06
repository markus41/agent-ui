import { html, render } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import '../../../packages/core/dist/components/action-card/action-card.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import { channels, messages, recipients } from './inbox-fixtures.js';
import { backButton, focusDetail, mountPoint, restoreListFocus } from './view.js';

type Message = (typeof messages)[number];
type Recipient = (typeof recipients)[number];
type Channel = (typeof channels)[number];
type Filter = 'All' | Message['folder'];
type Draft = { body: string; recipient: Recipient; channel: Channel };
type Request = Readonly<{ messageId: Message['id']; recipient: string; channel: Channel['id']; draft: string }>;
type Review =
  | { stage: 'draft' }
  | { stage: 'review' }
  | { stage: 'pending'; request: Request }
  | { stage: 'acknowledged'; request: Request };
type Thread = { draft: Draft; review: Review };

const root = mountPoint();
const threads = new Map<Message['id'], Thread>();
const folders: readonly Filter[] = ['All', 'Needs reply', 'Filed'];
let filter: Filter = 'All';
let selected: Message | undefined;
let detailOpen = false;

function threadFor(message: Message) {
  const existing = threads.get(message.id);
  if (existing) return existing;
  const recipient = message.recipient === 'mira' ? recipients[0] : recipients[1];
  const thread: Thread = {
    draft: { body: message.reply, recipient, channel: channels[0] },
    review: { stage: 'draft' },
  };
  threads.set(message.id, thread);
  return thread;
}

function openMessage(message: Message) {
  selected = message;
  detailOpen = true;
  draw();
  focusDetail(root);
}

function returnToInbox() {
  if (!selected) return;
  detailOpen = false;
  draw();
  restoreListFocus(root, selected.id);
}

function setFilter(event: Event) {
  if (!(event.target instanceof HTMLSelectElement)) return;
  const value = event.target.value;
  if (value !== 'All' && value !== 'Needs reply' && value !== 'Filed') return;
  filter = value;
  detailOpen = false;
  draw();
}

function inbox() {
  const inFolder = (folder: Filter) => messages.filter(message => {
    if (folder === 'All') return true;
    const acknowledged = threads.get(message.id)?.review.stage === 'acknowledged';
    return (acknowledged ? 'Filed' : message.folder) === folder;
  });
  const visible = inFolder(filter);
  return html`
    <section class="list-pane" aria-labelledby="inbox-list">
      <h2 id="inbox-list">Messages</h2>
      <div class="toolbar">
        <label for="list-filter">Folder</label>
        <select id="list-filter" .value=${filter} @change=${setFilter}>
          ${folders.map(folder => html`<option value=${folder} ?selected=${folder === filter}>
            ${folder} (${inFolder(folder).length})
          </option>`)}
        </select>
        <span class="muted" role="status">${visible.length} of ${messages.length} messages</span>
      </div>
      <ul class="selection">${visible.map(message => html`
        <li>
          <button type="button" data-open=${message.id}
            aria-current=${selected?.id === message.id ? 'true' : 'false'} @click=${() => openMessage(message)}>
            <span class="row-heading"><strong>${message.subject}</strong><small class="time">${message.time} UTC</small></span>
            <small>${message.sender} · ${threads.get(message.id)?.review.stage === 'acknowledged' ? 'Demo acknowledged' : message.folder}</small>
          </button>
        </li>
      `)}</ul>
    </section>`;
}

function destination(draft: Draft) {
  switch (draft.channel.id) {
    case 'dispatch': return draft.recipient.handle;
    case 'email': return draft.recipient.email;
    case 'sms': return draft.recipient.phone;
  }
}

function blockedReason(draft: Draft) {
  if (draft.channel.id === 'sms') return 'The sample host does not support SMS. Choose Email or Dispatch direct message.';
  if (draft.recipient.id === 'relay') return 'The external relay is outside the fictional dispatch directory. Choose a dispatch recipient.';
  if (draft.body.trim() === '') return 'Write a reply before approving the draft.';
  return '';
}

function showStage(thread: Thread, review: Review) {
  thread.review = review;
  draw();
  root.querySelector<HTMLElement>('#reply-heading')?.focus();
}

function approve(message: Message, thread: Thread) {
  const { draft, review } = thread;
  if (review.stage !== 'review' || blockedReason(draft)) return;
  const request: Request = Object.freeze({
    messageId: message.id,
    recipient: destination(draft),
    channel: draft.channel.id,
    draft: draft.body,
  });
  showStage(thread, { stage: 'pending', request });
  root.dispatchEvent(new CustomEvent('aui-showcase-send-requested', { bubbles: true, detail: request }));
}

function acknowledge(thread: Thread) {
  if (thread.review.stage !== 'pending') return;
  const request = thread.review.request;
  showStage(thread, { stage: 'acknowledged', request });
  root.dispatchEvent(new CustomEvent('aui-showcase-send-acknowledged', { bubbles: true, detail: request }));
}

function updateDestination(thread: Thread, event: Event) {
  if (!(event.target instanceof HTMLSelectElement)) return;
  const { name, value } = event.target;
  const recipient = recipients.find(option => option.id === value);
  const channel = channels.find(option => option.id === value);
  if (name === 'recipient' && recipient) thread.draft.recipient = recipient;
  if (name === 'channel' && channel) thread.draft.channel = channel;
}

function draftForm(thread: Thread) {
  const { draft } = thread;
  return html`
    <div class="fields" @change=${(event: Event) => updateDestination(thread, event)}>
      <div class="field">
        <label for="reply-recipient">Recipient</label>
        <select id="reply-recipient" name="recipient" .value=${draft.recipient.id}>
          ${recipients.map(option => html`<option value=${option.id} ?selected=${option === draft.recipient}>${option.name}</option>`)}
        </select>
      </div>
      <div class="field">
        <label for="reply-channel">Channel</label>
        <select id="reply-channel" name="channel" .value=${draft.channel.id}>
          ${channels.map(option => html`<option value=${option.id} ?selected=${option === draft.channel}>${option.label}</option>`)}
        </select>
      </div>
    </div>
    <div class="field">
      <label for="reply-body">Reply draft</label>
      <textarea id="reply-body" rows="4" .value=${draft.body} @input=${(event: Event) => {
        if (event.target instanceof HTMLTextAreaElement) draft.body = event.target.value;
      }}></textarea>
    </div>
    <div class="toolbar"><button class="primary" type="button" @click=${() => showStage(thread, { stage: 'review' })}>Review reply</button></div>`;
}

function draftReview(message: Message, thread: Thread) {
  const { draft } = thread;
  const reason = blockedReason(draft);
  return html`
    <aui-action-card phase="offered" summary="Send this reply?" status-copy=${reason ? 'Approval unavailable' : 'Waiting for your decision'}>
      <div class="stack">
        <dl class="facts">
          <div><dt>Recipient</dt><dd>${draft.recipient.name}<br>${destination(draft)}</dd></div>
          <div><dt>Channel</dt><dd>${draft.channel.label}</dd></div>
        </dl>
        <p class="draft-copy">${draft.body}</p>
        <p id="send-reason" class=${reason ? 'error' : 'muted'}>${reason || 'This demo records a local approval.'}</p>
      </div>
      <button slot="actions" type="button" @click=${() => showStage(thread, { stage: 'draft' })}>Edit reply</button>
      <button slot="actions" type="button" class="primary" aria-disabled=${String(Boolean(reason))}
        aria-describedby="send-reason" @click=${() => approve(message, thread)}>Approve draft</button>
    </aui-action-card>`;
}

function receipt(stage: Review['stage']) {
  if (stage === 'pending') return 'Draft approved. Waiting for demo acknowledgement.';
  if (stage === 'acknowledged') return 'Demo host acknowledged the reply. Nothing was sent externally.';
  return '';
}

function reply(message: Message, thread: Thread) {
  const review = thread.review;
  const { stage } = review;
  const heading = stage === 'draft' ? 'Draft reply' : stage === 'review' ? 'Review reply' : 'Send receipt';
  return html`<section class="section" aria-labelledby="reply-heading">
    <h3 id="reply-heading" tabindex="-1">${heading}</h3>
    ${stage === 'draft' ? draftForm(thread) : ''}
    ${stage === 'review' ? draftReview(message, thread) : ''}
    ${stage === 'pending' || stage === 'acknowledged' ? html`<dl class="facts">
      <div><dt>Recipient</dt><dd>${review.request.recipient}</dd></div>
      <div><dt>Channel</dt><dd>${channels.find(channel => channel.id === review.request.channel)?.label}</dd></div>
    </dl>` : ''}
    <p role="status" class="status">${receipt(stage)}</p>
    ${stage === 'pending' ? html`<div class="toolbar">
      <button type="button" @click=${() => acknowledge(thread)}>Simulate acknowledgement</button>
    </div>` : ''}
  </section>`;
}

function detail(message: Message) {
  return html`
    ${backButton('Back to inbox', returnToInbox)}
    <div class="stack">
      <h2 id="detail-heading" tabindex="-1">${message.subject}</h2>
      <p class="muted">${message.sender} · <span class="time">${message.time} UTC</span></p>
      <p class="message">${message.body}</p>
    </div>
    ${reply(message, threadFor(message))}`;
}

function draw() {
  render(html`<div class="workspace" data-view=${detailOpen ? 'detail' : 'list'}>
    ${inbox()}
    <section class="detail-pane" aria-label="Message and reply">
      ${selected && detailOpen ? keyed(selected.id, detail(selected)) : html`<p class="muted">Choose a message to read or reply.</p>`}
    </section>
  </div>`, root);
}

draw();
