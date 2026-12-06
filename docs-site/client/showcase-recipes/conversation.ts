import { CommandPalette, type CommandPaletteGroup } from '../../../packages/core/dist/components/command-palette/command-palette.js';
import { RichComposer } from '../../../packages/core/dist/components/rich-composer/rich-composer.js';
import { Transcript } from '../../../packages/core/dist/components/transcript/transcript.js';
import { transcriptHandoff } from '../../../scripts/catalog-presentations/transcript-handoff.mts';
import { mountAttachment } from './conversation-attachment.js';
import { mountPrompts } from './conversation-prompts.js';

const choices: { id: string; label: string; entries: { label: string; text: string }[] }[] = [
  { id: 'people', label: 'People', entries: [{ label: 'Casey Rivera', text: '@Casey Rivera' }, { label: 'Mara Patel', text: '@Mara Patel' }] },
  { id: 'commands', label: 'Commands', entries: [{ label: 'Summarize log', text: '/summarize' }, { label: 'List open checks', text: '/checks' }] },
  { id: 'surfaces', label: 'Surfaces', entries: [{ label: 'West dock queue', text: '#West dock queue' }, { label: 'North gate schedule', text: '#North gate schedule' }] },
  { id: 'files', label: 'Files', entries: [{ label: 'Ramp inspection PDF', text: 'ramp-inspection.pdf' }, { label: 'Handoff log', text: 'handoff-log.txt' }] },
];

function boot(): void {
  const transcript = document.querySelector('aui-transcript');
  const composer = document.querySelector('aui-rich-composer');
  const palette = document.querySelector('aui-command-palette');
  const trigger = document.querySelector('#handoff-picker');
  const status = document.querySelector('#handoff-status');
  const form = document.querySelector('.handoff-draft');
  if (!(transcript instanceof Transcript) || !(composer instanceof RichComposer)
    || !(palette instanceof CommandPalette) || !(trigger instanceof HTMLButtonElement) || !status || !form) return;

  transcript.entries = transcriptHandoff;
  composer.html = '<p>Please confirm the ramp inspection before the next shift.</p>';
  const insertions = new Map<string, string>();
  palette.groups = choices.map(({ id, label, entries }): CommandPaletteGroup => ({
    id, label, items: entries.map(({ label: name, text }) => {
      insertions.set(text, text);
      return { id: text, label: name, keywords: [label, text] };
    }),
  }));
  let capture: ReturnType<RichComposer['captureInsertionPoint']> = null;
  let draft = composer.html;
  let sent = 0;

  const insert = (text: string, point = composer.captureInsertionPoint()): boolean => {
    if (point?.(text)) {
      status.textContent = '';
      return true;
    }
    status.textContent = 'Could not insert here. Place the cursor in the draft and try again.';
    composer.focus({ preventScroll: true });
    return false;
  };

  const openPicker = () => {
    if (palette.open) return;
    capture = composer.captureInsertionPoint();
    if (!capture) return;
    palette.query = '';
    palette.open = true;
  };

  const closePicker = async (text?: string) => {
    const point = capture;
    capture = null;
    palette.open = false;
    await palette.updateComplete;
    if (palette.open) return;
    if (text !== undefined) insert(`${text} `, point);
    else if (!point?.()) composer.focus({ preventScroll: true });
  };

  const attachment = mountAttachment();
  mountPrompts(insert);
  trigger.addEventListener('pointerdown', event => {
    if (event.button === 0) event.preventDefault();
  });
  trigger.addEventListener('click', openPicker);
  composer.addEventListener('keydown', event => {
    if (event.isComposing || event.key !== '/' || (!event.ctrlKey && !event.metaKey)) return;
    event.preventDefault();
    openPicker();
  });
  palette.addEventListener('aui-command-palette-dismissed', () => { void closePicker(); });
  palette.addEventListener('aui-command-palette-command-selected', event => {
    if (!(event instanceof CustomEvent) || typeof event.detail?.id !== 'string') return;
    const text = insertions.get(event.detail.id);
    if (text) void closePicker(text);
  });

  const send = () => {
    const file = attachment?.current();
    if (file?.phase === 'failed' || file?.phase === 'inspecting') {
      status.textContent = 'Resolve the attachment before sending the sample.';
      return;
    }
    const template = document.createElement('template');
    template.innerHTML = draft;
    const content = [...template.content.childNodes].map(node => node.textContent).join('\n').trim();
    if (content === '') {
      status.textContent = 'Write a handoff before sending.';
      composer.focus({ preventScroll: true });
      return;
    }
    transcript.entries = [...transcript.entries, {
      id: `sample-${++sent}`, speaker: 'user', speakerLabel: 'Mara · User', at: '09:44', status: 'complete',
      content: file?.phase === 'attached' ? `${content}\nAttachment: ${file.file.name}` : content,
    }];
    draft = '';
    composer.html = '';
    if (file?.phase === 'attached') attachment?.clear();
    status.textContent = 'Sample handoff added to the conversation.';
    composer.focus({ preventScroll: true });
  };

  composer.addEventListener('aui-rich-composer-changed', event => {
    if (event instanceof CustomEvent && typeof event.detail?.html === 'string') {
      draft = event.detail.html;
      composer.html = draft;
    }
  });
  composer.addEventListener('aui-rich-composer-submitted', send);
  form.addEventListener('submit', event => { event.preventDefault(); send(); });
}

boot();
