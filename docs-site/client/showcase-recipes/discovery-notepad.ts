import { html, render } from 'lit';
import { Textarea } from '../../../packages/core/dist/components/textarea/textarea.js';
import { sampleOperatorNote } from '../../../examples/mcp-workspace/discovery-capture.mjs';
import { eventText } from './workspace-browser.ts';

const noteKey = 'aui.discovery.returns.operator-note';
const maxLength = 4_000;

export function mountNotepad(root: HTMLElement) {
  let saved = '';
  let draft = '';
  let submission = '';
  try {
    saved = (sessionStorage.getItem(noteKey) ?? '').slice(0, maxLength);
    draft = saved;
    if (saved) submission = 'Last saved note restored.';
  } catch {
    submission = 'Tab storage is unavailable. Keep this page open to retain your draft.';
  }

  function update(value: string) {
    draft = value;
    submission = '';
    paint();
  }

  function save() {
    if (draft === saved) return;
    try {
      sessionStorage.setItem(noteKey, draft);
      saved = draft;
      submission = draft ? 'Notes saved in this tab.' : 'Saved notes cleared.';
    } catch {
      submission = 'Could not save in this tab. Your draft is still here.';
    }
    paint();
  }

  function useSample() {
    if (draft) return;
    update(sampleOperatorNote);
    const editor = root.querySelector('aui-textarea');
    if (editor instanceof Textarea) editor.focus();
  }

  function paint() {
    const changed = draft !== saved;
    render(html`<h2>Operator notes</h2>
      <p>Save notes for this tab. Reloading restores the last saved version. An unsaved draft stays here while you use the interview tools.</p>
      <aui-textarea label="Operator notes" id="operator-note" .value=${draft} .rows=${5} .maxlength=${maxLength} resizable
        @aui-textarea-input-requested=${(event: Event) => update(eventText(event, 'value'))}></aui-textarea>
      <div class="discovery-capture-actions">
        <button class="primary" type="button" aria-disabled=${!changed} @click=${save}>Save notes</button>
        <button type="button" ?disabled=${Boolean(draft)} @click=${useSample}>Use sample note</button>
        <span role="status">${submission || (changed ? 'Unsaved changes' : '')}</span>
      </div>`, root);
  }

  paint();
}
