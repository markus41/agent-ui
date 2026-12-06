import { characters, characterId, sceneFor, type CharacterId } from '../lib/conversation-scenes.mts';
import { conversationMode, type ConversationMode } from './live-conversation.ts';
import { createTranscript, plainLine } from './conversation-transcript.ts';
import { wireAttachment } from './conversation-attachment.ts';
import { createRunner } from './conversation-run.ts';

type Entry = { name: string; tagName: string };
export type Target = { name: string; cast: CharacterId };
export type ResolveComponent = (target: Target) => Promise<{
  props: Record<string, unknown>;
  stage: (isCurrent: () => boolean, refresh: boolean) => Promise<void>;
  inline: (container: HTMLElement) => Promise<void>;
}>;
type Open = (target: Target, options?: { signal?: AbortSignal; refresh?: boolean }) => Promise<boolean>;

const selectionKey = 'aui-conversation-selection';

const suggestions = [
  ['approve', 'ApprovalCard'], ['approval', 'ApprovalCard'], ['decree', 'ApprovalCard'],
  ['invoice', 'DataGrid'], ['invoices', 'DataGrid'], ['table', 'DataGrid'], ['fees', 'DataGrid'],
  ['receipt', 'UndoReceipt'], ['undo', 'UndoReceipt'], ['morale', 'StatTile'],
  ['trend', 'StatTile'], ['metric', 'StatTile'], ['chart', 'Chart'],
  ['search', 'CommandPalette'], ['checklist', 'CapabilityChecklist'], ['reasoning', 'ReasoningPanel'],
];

function words(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z0-9]+/g)?.join(' ') ?? '';
}

function resolveEntry(prompt: string, entries: readonly Entry[], cast: CharacterId) {
  const curated = characters[cast].scenes.find(scene => words(scene.cue) === words(prompt));
  if (curated) return curated.component;
  const query = ` ${words(prompt)} `;
  const candidates = entries.flatMap(({ name, tagName }) => [
    { name, alias: words(name) }, { name, alias: words(name.toLowerCase()) }, { name, alias: words(tagName) },
  ]);
  candidates.sort((a, b) => b.alias.length - a.alias.length);
  return candidates.find(({ alias }) => query.includes(` ${alias} `))?.name
    ?? suggestions.find(([alias]) => query.includes(` ${alias} `))?.[1];
}

function find<T extends Element = HTMLElement>(selector: string) {
  return document.querySelector<T>(selector);
}

function selectCharacter(cast: CharacterId) {
  const scene = find('.conversation');
  const character = characters[cast];
  if (scene) scene.dataset.scene = cast;
  const radio = find<HTMLInputElement>(`[name="character"][value="${cast}"]`);
  if (radio) radio.checked = true;
  find('[data-scene-room]').textContent = character.room;
  find('[data-scene-line]').textContent = character.line;
  const prompts = character.scenes.map(({ cue }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.prompt = cue;
    button.textContent = cue;
    return button;
  });
  find('[data-scene-prompts]').replaceChildren(...prompts);
}

function showScene({ name, cast }: Target, opening: boolean, changed: boolean) {
  const scene = sceneFor(cast, name);
  find('[data-scene-title]').textContent = scene?.heading ?? name;
  find('[data-scene-component]').textContent = name;
  find('[data-scene-line]').textContent = opening ? characters[cast].line : scene?.line ?? characters[cast].room + ' · ' + name;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-scene-prompts] button')) {
    button.setAttribute('aria-pressed', String(button.dataset.prompt === scene?.cue));
  }
  if (changed) find('[data-scene-outcome]').hidden = true;
}

function embeddedSelection(): Target | undefined {
  if (window.parent === window) return;
  try {
    const stored = sessionStorage.getItem(selectionKey);
    if (!stored) return;
    const [cast, name] = stored.split(':');
    if (name) return { cast: characterId(cast), name };
  } catch {
    // The demo also works when session storage is disabled.
  }
}

export function initialConversation(requested?: string, inFragment = false): Target {
  const fromUrl = new URLSearchParams(location.search).get('cast');
  const embedded = embeddedSelection();
  const cast = characterId(fromUrl ?? (inFragment ? undefined : embedded?.cast));
  const name = requested ?? (fromUrl ? undefined : embedded?.name) ?? characters[cast].scenes[0].component;
  return { cast, name };
}

function rememberComponent({ name, cast }: Target) {
  const url = new URL(location.href);
  url.searchParams.set('cast', cast);
  url.hash = new URLSearchParams({ entry: name }).toString();
  history.replaceState(null, '', url);
}

function saveEmbeddedComponent({ name, cast }: Target) {
  if (window.parent === window) return;
  try { sessionStorage.setItem(selectionKey, `${cast}:${name}`); } catch { /* Storage is optional. */ }
}

function handleRequests(status: HTMLElement, resolve: ResolveComponent, initial: Target): Open {
  let version = 0;
  let current = initial;
  return async (target, { signal, refresh = false } = {}) => {
    const request = ++version;
    const isCurrent = () => request === version && !signal?.aborted;
    const clearStatus = () => {
      if (request === version) status.textContent = '';
    };
    signal?.addEventListener('abort', clearStatus, { once: true });
    status.textContent = `Opening ${target.name}…`;
    try {
      const component = await resolve(target);
      if (!isCurrent()) return false;
      await component.stage(isCurrent, refresh);
      if (!isCurrent()) return false;
      const opening = target === initial || target.cast !== current.cast;
      const changed = target.name !== current.name || target.cast !== current.cast;
      if (changed) rememberComponent(target);
      current = target;
      saveEmbeddedComponent(target);
      clearStatus();
      showScene(target, opening, changed || refresh);
      return true;
    } catch {
      if (isCurrent()) status.textContent = `Could not open ${target.name}. Choose another component or try again.`;
      return false;
    } finally {
      signal?.removeEventListener('abort', clearStatus);
    }
  };
}

function button(selector: string) {
  return find<HTMLButtonElement>(selector);
}

function summary(label: string, content: HTMLElement) {
  const details = document.createElement('details');
  const heading = document.createElement('summary');
  heading.textContent = label;
  details.append(heading, content);
  return details;
}

function componentCard({ target, component, replay }: {
  target: Target;
  component: Awaited<ReturnType<ResolveComponent>>;
  replay: Open;
}) {
  const card = document.createElement('div');
  card.className = 'conversation-reply-card';
  const link = document.createElement('a');
  link.href = '#conversation-preview';
  link.dataset.replayComponent = target.name;
  link.textContent = `Open ${target.name} on stage`;
  link.addEventListener('click', async event => {
    event.preventDefault();
    if (await replay(target)) find('#conversation-preview')?.focus({ preventScroll: false });
  });
  const label = document.createElement('strong');
  label.textContent = target.name;
  const props = document.createElement('pre');
  props.textContent = JSON.stringify(component.props, null, 2);
  props.tabIndex = 0;
  const inline = document.createElement('div');
  inline.className = 'conversation-inline';
  inline.inert = true;
  const preview = summary('Inline preview', inline);
  preview.addEventListener('toggle', async () => {
    if (!preview.open || inline.childElementCount > 0) return;
    try {
      await component.inline(inline);
    } catch {
      inline.textContent = 'Inline preview could not load.';
    }
  });
  card.append(label, preview, summary('Inspect props', props), link);
  return card;
}

function composer(form: HTMLFormElement, submit: (prompt: string, sample?: boolean) => boolean) {
  const input = form.querySelector<HTMLInputElement>('#prompt');
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (submit(input.value.trim())) input.value = '';
  });
}

function sourceControls(set: (target: Target) => Promise<boolean>, picker: HTMLSelectElement, entries: readonly Entry[], cast: () => CharacterId) {
  picker.addEventListener('change', () => { void set({ name: picker.value, cast: cast() }); });
  find('[data-surprise]')?.addEventListener('click', () => {
    const pool = entries.filter(entry => entry.name !== picker.value);
    const choice = pool[Math.floor(Math.random() * pool.length)];
    if (choice) void set({ name: choice.name, cast: cast() });
  });
}

export async function initConversation(picker: HTMLSelectElement, entries: readonly Entry[], resolve: ResolveComponent, initial: Target) {
  const form = find<HTMLFormElement>('[data-conversation-form]');
  const log = find('[data-conversation-messages]');
  const stageStatus = find('[data-conversation-status]');
  if (!form || !log || !stageStatus) return;

  const modeLabel = find('[data-conversation-mode]');
  const status = find('[data-live-status]');
  const send = button('[data-send]');
  const stop = button('[data-stop]');
  const retry = button('[data-retry]');
  const transcript = createTranscript(log, button('[data-follow]'), button('[data-jump-latest]'), button('[data-next-unread]'));
  const attachment = wireAttachment(find('[data-attachment-tray]'));
  const open = handleRequests(stageStatus, resolve, initial);
  const resolveMode = conversationMode();
  let mode: ConversationMode;
  let busy = false;
  let turnSequence = 0;
  let cast = initial.cast;
  let last: { prompt: string; mode: ConversationMode };
  const runner = createRunner(status, retry, running => {
    busy = running;
    send.setAttribute('aria-disabled', String(running));
    stop.disabled = !running;
    if (!running && document.activeElement === stop) send.focus();
  });

  const enter: Open = target => {
    runner.stop();
    if (cast !== target.cast) {
      cast = target.cast;
      selectCharacter(cast);
    }
    return open(target, { refresh: true });
  };

  function submit(prompt: string, sample = false) {
    if (!prompt || !mode || busy) return false;
    const request = { prompt, cast, component: picker.value, runId: String(++turnSequence) };
    const turnMode = sample ? 'sample' : mode;
    last = { prompt, mode: turnMode };
    const file = attachment();
    plainLine(transcript, { name: 'You', role: 'You' }, file ? `${prompt}\nAttachment: ${file} (local draft)` : prompt);
    const reply = transcript.start({ name: characters[cast].name, role: 'Assistant', mode: turnMode });
    const sampleEntry = turnMode === 'sample' ? resolveEntry(prompt, entries, cast) : undefined;
    void runner.ask({
      request, mode: turnMode, reply, sampleEntry, onChange: () => transcript.changed(),
      async onComponent(name, signal) {
        if (!entries.some(entry => entry.name === name)) return;
        const target = { name, cast: request.cast };
        const slot = document.createElement('div');
        reply.append(slot);
        const opening = open(target, { signal });
        try {
          const component = await resolve(target);
          if (signal.aborted) {
            slot.remove();
            return;
          }
          slot.append(componentCard({ target, component, replay: enter }));
          transcript.changed();
        } catch {
          slot.remove();
        }
        await opening;
      },
    });
    return true;
  }

  stop.addEventListener('click', runner.stop);
  retry.addEventListener('click', () => { if (last) submit(last.prompt, last.mode === 'sample'); });
  composer(form, submit);
  sourceControls(enter, picker, entries, () => cast);

  find('[data-character]').addEventListener('change', () => {
    const next = characterId(find<HTMLInputElement>('[name="character"]:checked')?.value);
    void enter({ name: characters[next].scenes[0].component, cast: next });
    plainLine(transcript, { name: characters[next].name, role: 'Assistant' }, characters[next].line);
  });

  find('[data-scene-prompts]').addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const cue = event.target.closest<HTMLButtonElement>('[data-prompt]')?.dataset.prompt;
    if (cue) submit(cue, true);
  });

  selectCharacter(cast);
  plainLine(transcript, { name: characters[cast].name, role: 'Assistant' }, characters[cast].line);
  const opening = open(initial);
  mode = await resolveMode;
  modeLabel.dataset.mode = mode;
  modeLabel.textContent = mode === 'live' ? 'Live mode · Sends to the connected provider.' : 'Sample mode · Sends a scripted reply with fictional data.';
  send.setAttribute('aria-disabled', 'false');
  send.disabled = false;
  await opening;
}
