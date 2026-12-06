import { html } from 'lit';
import '../../../packages/core/dist/components/command-palette/command-palette.js';
import type { CommandPalette, CommandPaletteItem } from '../../../packages/core/dist/components/command-palette/command-palette.js';
import '../../../packages/core/dist/components/key-chord/key-chord.js';
import { eventText, focusControl } from './workspace-browser.ts';
import type { Tabs } from '../../../packages/core/dist/components/tabs/tabs.js';
import { panes, type WorkspaceLocation } from './workspace-location.ts';

type Pane = WorkspaceLocation['pane'];

const apple = /Mac|iPhone|iPad/.test(navigator.platform);
const shortcut = apple ? '⌘K' : 'Ctrl+K';
const keys = [{ label: apple ? '⌘' : 'Ctrl', spoken: apple ? 'Command' : 'Control' }, { label: 'K', spoken: 'K' }];
const local = {
  id: 'views',
  label: 'Workspace panes',
  items: panes.map(pane => ({ id: pane.id, label: 'Open ' + pane.label, description: 'Current workspace' })),
};

function isRemoteItem(value: unknown): value is CommandPaletteItem {
  return typeof value === 'object' && value !== null
    && 'id' in value && typeof value.id === 'string'
    && panes.some(pane => value.id === 'remote:' + pane.id)
    && 'label' in value && typeof value.label === 'string'
    && 'description' in value && typeof value.description === 'string'
    && 'keywords' in value && Array.isArray(value.keywords) && value.keywords.every(word => typeof word === 'string');
}

export function workspaceCommands(root: HTMLElement, navigate: (pane: Pane) => void) {
  let remote: CommandPaletteItem[] = [];
  let pending: AbortController | undefined;
  let origin: HTMLElement | undefined;

  const palette = () => root.querySelector<CommandPalette>('aui-command-palette');
  const connection = (copy: string) => {
    const status = root.querySelector('#dispatch-command-state');
    if (status) status.textContent = copy;
  };

  function groups(status: string) {
    const statusRow = { id: 'remote-status', label: status, disabled: true };
    const remoteGroup = { id: 'remote', label: 'Sample review host', items: remote.length ? remote : [statusRow] };
    const element = palette();
    if (element) element.groups = [local, remoteGroup];
  }

  async function open() {
    const element = palette();
    if (!element || element.open) return;
    origin = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    element.query = '';
    element.open = true;
    remote = [];
    groups('Connecting to review host');
    connection('Connecting to the sample review host.');
    const request = new AbortController();
    pending = request;
    try {
      const response = await fetch('./workspace-commands.json', { signal: request.signal });
      if (!response.ok) throw new Error('Missing review commands');
      const data: unknown = await response.json();
      if (request.signal.aborted) return;
      if (!Array.isArray(data) || !data.every(isRemoteItem)) throw new Error('Invalid review commands');
      remote = data;
      connection('Sample review host connected.');
      groups('No tools on review host');
    } catch {
      if (request.signal.aborted) return;
      remote = [];
      connection('Sample review host unavailable. Workspace panes are still searchable.');
      groups('Review host unavailable');
    }
  }

  async function close() {
    pending?.abort();
    const element = palette();
    if (!element) return;
    element.open = false;
    await element.updateComplete;
    if (!element.open) origin?.focus();
  }

  async function choose(event: Event) {
    const id = eventText(event, 'id');
    const pane = panes.find(item => item.id === id || 'remote:' + item.id === id)?.id;
    if (!pane) return;
    if (id.startsWith('remote:') && !remote.some(item => item.id === id)) return;
    await close();
    navigate(pane);
    await root.querySelector<Tabs>('.dispatch-tabs')?.updateComplete;
    focusControl(root, pane === 'stage' ? 'dispatch-stage' : 'workspace-' + pane + '-heading');
  }

  window.addEventListener('keydown', event => {
    const editable = event.composedPath().some(node => node instanceof HTMLElement
      && (node.isContentEditable || node.matches('input, textarea, select, [role="textbox"]')));
    if (editable || event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey
      || event.key.toLowerCase() !== 'k' || !(apple ? event.metaKey : event.ctrlKey)) return;
    event.preventDefault();
    void open();
  });

  return () => html`<div class="dispatch-command-bar">
    <button type="button" @click=${open}>Search workspace <aui-key-chord .keys=${keys}></aui-key-chord></button>
    <span id="dispatch-command-state" class="muted" role="status"></span>
    <aui-command-palette label="Workspace commands" placeholder="Search views and review tools"
      shortcut=${shortcut} @aui-command-palette-dismissed=${close}
      @aui-command-palette-command-selected=${choose}></aui-command-palette>
  </div>`;
}
