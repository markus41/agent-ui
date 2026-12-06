import { html, nothing } from 'lit';
import { dispatchWorkspaces } from '../../../examples/mcp-workspace/dispatch.mjs';
import type { Repository, Workspace, WorkspaceLocation } from './workspace-location.ts';
import { focusControl } from './workspace-browser.ts';

type Destination = 'stage' | 'activity' | 'evidence';
type Favorite = { workspace: Workspace; repo: Repository; pane: Destination; label: string };

const destinations = [
  { pane: 'stage', label: 'Stage' },
  { pane: 'activity', label: 'Activity' },
  { pane: 'evidence', label: 'Evidence' },
] as const;

const prefix = 'aui-dispatch-pin:';
const key = (item: Favorite) => prefix + item.repo.id + '/' + item.pane;
const available = dispatchWorkspaces.flatMap(workspace => workspace.repos.flatMap(repo =>
  destinations.map(destination => ({ workspace, repo, ...destination }))));

export function workspaceFavorites(root: HTMLElement, refresh: () => void, navigate: (favorite: Favorite) => void) {
  const favorites = new Set<string>();
  let announcement = '';
  let memoryOnly = false;

  function read() {
    try {
      for (const item of available) {
        const id = key(item);
        if (localStorage.getItem(id) === '1') favorites.add(id);
        else favorites.delete(id);
      }
    } catch {
      memoryOnly = true;
    }
  }

  function toggle(item: Favorite) {
    const id = key(item);
    const pin = !favorites.has(id);
    if (pin) favorites.add(id);
    else favorites.delete(id);
    try {
      if (pin) localStorage.setItem(id, '1');
      else localStorage.removeItem(id);
    } catch {
      memoryOnly = true;
    }
    announcement = `${item.label} in ${item.repo.label} ${pin ? 'pinned' : 'unpinned'}.`;
    refresh();
  }

  function remove(item: Favorite) {
    toggle(item);
    focusControl(root, 'dispatch-favorites-heading');
  }

  function pinned() {
    return available.filter(item => favorites.has(key(item)));
  }

  function shortcuts() {
    const items = pinned();
    if (items.length === 0) return nothing;
    return html`<nav class="dispatch-favorite-shortcuts" aria-label="Pinned shortcuts">
      ${items.map(item => html`<button type="button" @click=${() => navigate(item)}>${item.label} · ${item.repo.label}</button>`)}
    </nav>`;
  }

  read();
  window.addEventListener('storage', event => {
    if (event.key !== null && !event.key.startsWith(prefix)) return;
    read();
    refresh();
  });

  function pinControls(active: WorkspaceLocation) {
    return destinations.map(destination => {
      const item = { workspace: active.workspace, repo: active.repo, ...destination };
      return html`<button type="button" aria-pressed=${favorites.has(key(item))}
        @click=${() => toggle(item)}>Pin ${item.label}</button>`;
    });
  }

  return {
    count: () => favorites.size,
    shortcuts,
    announcement: () => announcement,
    panel: (active: WorkspaceLocation) => html`<section class="dispatch-home-section" aria-labelledby="dispatch-favorites-heading">
      <header class="dispatch-tool-header">
        <h2 id="dispatch-favorites-heading" tabindex="-1">Favorites</h2>
        <p>Pin a pane in ${active.repo.label} for quick access.</p>
      </header>
      <div class="dispatch-tool-actions">${pinControls(active)}</div>
      ${pinned().length ? html`
        <ul class="dispatch-favorite-list">
          ${pinned().map(item => html`<li>
            <span>${item.label} · ${item.workspace.title} / ${item.repo.label}</span>
            <button type="button" aria-label=${'Unpin ' + item.label + ' from ' + item.repo.label}
              @click=${() => remove(item)}>Unpin</button>
          </li>`)}
        </ul>
      ` : html`<p>No pinned shortcuts yet.</p>`}
      ${memoryOnly ? html`<p>Favorites are available for this visit. Browser storage is unavailable.</p>` : nothing}
    </section>`,
  };
}
