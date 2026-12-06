import { html, nothing, render } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/source-chips/source-chips.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import {
  firstQuestion, questionIds, questionLimit, questions, readSavedQuestion, writeSavedQuestion,
  type QuestionId, type QuestionStatus,
} from './fixture.ts';

const bank = document.querySelector<HTMLElement>('#question-bank');
const editor = document.querySelector<HTMLElement>('#question-editor');
const sourceDialog = document.querySelector<HTMLDialogElement>('#source-excerpt');
const sourceBody = document.querySelector<HTMLElement>('#source-body');
const announcement = document.querySelector<HTMLElement>('#announcement');
const simulate = document.querySelector<HTMLInputElement>('#reject-save');

if (!bank || !editor || !sourceDialog || !sourceBody || !announcement || !simulate) {
  throw new Error('The question bank is missing required page elements.');
}

const views = { bank, editor, sourceDialog, sourceBody, announcement, simulate };
const filters = ['All questions', 'Suggested', 'Edited', 'Reviewed'] as const;
const saved = new Map(questionIds.map(id => [id, readSavedQuestion(id)]));
const drafts = new Map<QuestionId, string>();
let selected = firstQuestion;
let filter: (typeof filters)[number] = 'All questions';
let saveMessage = '';
let saveFailed = false;
let sourceTrigger: HTMLElement | null = null;

function currentPrompt(id: QuestionId) {
  return saved.get(id) ?? questions[id].prompt;
}

function status(id: QuestionId): QuestionStatus {
  return saved.get(id) ? 'Edited' : questions[id].status;
}

function showBank() {
  const visible = questionIds.filter(id => filter === 'All questions' || status(id) === filter);
  render(html`
    <div class="bank-header">
      <label for="question-filter">Question status</label>
      <select id="question-filter" @change=${(event: Event) => changeFilter(event.currentTarget)}>
        ${filters.map(label => html`<option .selected=${label === filter}>${label}</option>`)}
      </select>
    </div>
    ${visible.length ? html`
      <ul class="question-list">
        ${repeat(visible, id => id, id => html`<li>
          <button class="question-row" type="button" id=${`question-${id}`}
            aria-current=${selected === id ? 'true' : nothing} @click=${() => openQuestion(id)}>
            <span class="row-meta"><span>${questions[id].topic}</span>
              <aui-status-pill .label=${status(id)}></aui-status-pill>
            </span>
            <span class="row-prompt">${currentPrompt(id)}</span>
          </button>
        </li>`)}
      </ul>` : html`<p class="bank-empty">No questions have this status.</p>`}
  `, views.bank);
}

function changeFilter(target: EventTarget | null) {
  if (!(target instanceof HTMLSelectElement)) return;
  const next = filters[target.selectedIndex];
  if (!next) return;
  filter = next;
  showBank();
}

function openQuestion(id: QuestionId) {
  selected = id;
  saveMessage = '';
  saveFailed = false;
  document.body.dataset.questionView = 'editor';
  showBank();
  showEditor();
  document.getElementById('editor-title')?.focus();
}

function backToBank() {
  document.body.dataset.questionView = 'bank';
  const target = document.getElementById(`question-${selected}`) ?? document.getElementById('question-filter');
  target?.focus();
}

function updateDraft(target: EventTarget | null) {
  if (!(target instanceof HTMLTextAreaElement)) return;
  drafts.set(selected, target.value);
  saveMessage = '';
  saveFailed = false;
  views.announcement.textContent = '';
  showEditor();
}

function finishSave(message: string, failed = false) {
  saveMessage = message;
  saveFailed = failed;
  showEditor();
  views.announcement.textContent = failed ? `${message} Retry save when ready.` : message;
}

function saveQuestion(event: SubmitEvent) {
  event.preventDefault();
  const text = drafts.get(selected);
  if (!text?.trim() || text === currentPrompt(selected) || text.length > questionLimit) return;

  if (views.simulate.checked) {
    views.simulate.checked = false;
    finishSave('The simulated save was rejected. Your draft is still here.', true);
    return;
  }
  if (!writeSavedQuestion(selected, text)) {
    finishSave('This browser could not save the question. Allow session storage.', true);
    return;
  }

  saved.set(selected, text);
  drafts.delete(selected);
  showBank();
  finishSave('Question saved for this browser session.');
}

function openSource(event: Event) {
  const { source } = questions[selected];
  const chip = event.currentTarget;
  const trigger = chip instanceof HTMLElement ? chip.shadowRoot?.activeElement : null;
  sourceTrigger = trigger instanceof HTMLElement ? trigger : null;
  render(html`
    <h3>${source.title}</h3>
    <p class="source-section">${source.section}</p>
    <blockquote>${source.excerpt}</blockquote>
    <p class="source-section">Fictional meeting material</p>
  `, views.sourceBody);
  views.sourceDialog.showModal();
}

function showEditor() {
  const question = questions[selected];
  const prompt = currentPrompt(selected);
  const text = drafts.get(selected) ?? prompt;
  const canSave = Boolean(text.trim()) && text !== prompt;
  const feedback = saveMessage || (text === prompt ? '' : 'Unsaved edit');
  render(html`
    <div class="editor-heading">
      <button class="back-button" type="button" @click=${backToBank}>All questions</button>
      <div class="title-row">
        <h2 id="editor-title" tabindex="-1">${question.topic}</h2>
        <aui-status-pill .label=${status(selected)}></aui-status-pill>
      </div>
      <p>${question.reason}</p>
    </div>
    <form @submit=${saveQuestion}>
      <div class="edit-field">
        <label for="prompt">Meeting question</label>
        <textarea id="prompt" name="prompt" maxlength=${questionLimit} rows="4" .value=${text}
          @input=${(event: Event) => updateDraft(event.currentTarget)}></textarea>
      </div>
      <aui-source-chips label="Source" .sources=${[{
        id: selected, label: question.source.title, kind: 'Notes', note: question.source.section,
        url: '#source-excerpt',
      }]} @aui-source-activated=${openSource}></aui-source-chips>
      <div class="save-row">
        <button class="primary" type="submit" aria-disabled=${!canSave}>${saveFailed ? 'Retry save' : 'Save question'}</button>
        ${feedback ? html`<p class="save-message" data-failed=${saveFailed}>${feedback}</p>` : nothing}
      </div>
    </form>
  `, views.editor);
}

views.sourceDialog.addEventListener('close', () => sourceTrigger?.focus());
showBank();
showEditor();
