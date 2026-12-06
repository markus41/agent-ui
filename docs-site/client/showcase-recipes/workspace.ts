import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/menu/menu.js';
import '../../../packages/core/dist/components/nav-item/nav-item.js';
import '../../../packages/core/dist/components/record-list/record-list.js';
import '../../../packages/core/dist/components/select/select.js';
import '../../../packages/core/dist/components/tree-view/tree-view.js';
import '../../../packages/core/dist/components/user-card/user-card.js';
import type { Tabs } from '../../../packages/core/dist/components/tabs/tabs.js';
import { dispatchProjects, dispatchWorkspaces } from '../../../examples/mcp-workspace/dispatch.mjs';
import { initialLocation, locationHref, panes, readLocation, unavailable } from './workspace-location.ts';
import type { Repository, Workspace, WorkspaceLocation } from './workspace-location.ts';
import { workspacePanels } from './workspace-panels.ts';
import { workspaceCommands } from './workspace-commands.ts';
import { eventText as field, focusControl } from './workspace-browser.ts';
import { mountStage } from './workspace-stage.ts';
import { workspaceConnection } from './workspace-connection.ts';
import { workspaceFavorites } from './workspace-favorites.ts';
import { workspaceNotifications } from './workspace-notifications.ts';

const workspaceChoices = dispatchWorkspaces.map(workspace => ({ id: workspace.id, label: workspace.title }));
const wideRail = matchMedia('(min-width: 68rem)');
type WorkspaceTool = 'connection' | 'notifications' | 'favorites';

function mount(root: HTMLElement) {
  const remembered = new Map<string, WorkspaceLocation>();
  const lastWorktree = new Map<string, WorkspaceLocation['worktree']>();
  let active = readLocation(new URLSearchParams(location.search));
  let inspected = active.worktree;
  let menuOpen = false;
  let railOpen = wideRail.matches;
  let expanded = dispatchWorkspaces.map(workspace => workspace.id);
  let pickerOpen = false;
  let message = '';
  let showStage: ReturnType<typeof mountStage>;
  let tool: WorkspaceTool | undefined;
  const workspacePanel = workspacePanels(root, paint);
  const commands = workspaceCommands(root, pane => setLocation({ ...active, pane }));
  const connection = workspaceConnection(root, paint);
  const notifications = workspaceNotifications(root, paint, target => {
    if (target === 'connection') {
      tool = 'connection';
      paint();
      focusControl(root, 'dispatch-connection-heading');
      return;
    }
    void openPane({ ...active, pane: target });
  });
  const favorites = workspaceFavorites(root, paint, favorite => {
    void openPane({ ...favorite, worktree: lastWorktree.get(favorite.repo.id) ?? favorite.repo.worktrees[0] });
  });

  async function openPane(next: WorkspaceLocation) {
    tool = undefined;
    setLocation(next);
    await root.querySelector<Tabs>('.dispatch-tabs')?.updateComplete;
    focusControl(root, next.pane === 'stage' ? 'dispatch-stage' : 'workspace-' + next.pane + '-heading');
  }

  function toggleTool(next: WorkspaceTool) {
    tool = tool === next ? undefined : next;
    paint();
  }

  function tools() {
    const panels = { connection, notifications: notifications.panel, favorites: () => favorites.panel(active) };
    const buttons = [
      { id: 'connection', label: 'Review connection' },
      { id: 'notifications', label: `Notifications (${notifications.count()})` },
      { id: 'favorites', label: `Favorites (${favorites.count()})` },
    ] as const;
    return html`
      <div class="dispatch-workspace-toolbar">
        ${commands()}
        <div class="dispatch-home-controls">
          ${buttons.map(button => html`
            <button type="button" aria-expanded=${tool === button.id} aria-controls="dispatch-workspace-tool"
              @click=${() => toggleTool(button.id)}>${button.label}</button>
          `)}
        </div>
      </div>
      ${favorites.shortcuts()}
      <p class="sr-only" role="status">${favorites.announcement()}</p>
      <div id="dispatch-workspace-tool" ?hidden=${!tool}>${tool ? panels[tool]() : nothing}</div>`;
  }

  function remember() {
    remembered.set(active.workspace.id, active);
    lastWorktree.set(active.repo.id, active.worktree);
  }

  function setLocation(next: WorkspaceLocation, announce = '') {
    const href = locationHref(next);
    if (href !== location.href) history.pushState(null, '', href);
    active = next;
    inspected = active.worktree;
    remember();
    message = announce;
    paint();
  }

  function focusMenuTrigger() {
    root.querySelector<HTMLButtonElement>('#dispatch-workspace-trigger')?.focus();
  }

  function closeMenu(event?: Event) {
    menuOpen = false;
    paint();
    const reason = event ? field(event, 'reason') : '';
    if (reason !== 'tab') focusMenuTrigger();
  }

  function chooseWorkspace(id: string) {
    const workspace = dispatchWorkspaces.find(item => item.id === id);
    if (!workspace) return;
    menuOpen = false;
    setLocation(remembered.get(workspace.id) ?? initialLocation(workspace), `Opened ${workspace.title}.`);
    focusMenuTrigger();
  }

  function chooseRepository(workspace: Workspace, repo: Repository) {
    if (!wideRail.matches) railOpen = false;
    const prior = remembered.get(workspace.id) ?? initialLocation(workspace);
    setLocation({ workspace, repo, pane: prior.pane, worktree: lastWorktree.get(repo.id) ?? repo.worktrees[0] }, `Opened ${repo.label}.`);
    if (!wideRail.matches) root.querySelector<HTMLElement>('#dispatch-rail-toggle')?.focus();
  }

  function chooseProject(event: Event) {
    const id = field(event, 'key');
    const workspace = dispatchWorkspaces.find(item => item.repos.some(repo => repo.id === id));
    const repo = workspace?.repos.find(item => item.id === id);
    if (workspace && repo) chooseRepository(workspace, repo);
  }

  function expandProject(event: Event) {
    const id = field(event, 'key');
    if (!dispatchWorkspaces.some(workspace => workspace.id === id)) return;
    const open = event instanceof CustomEvent && event.detail?.expanded === true;
    expanded = open ? [...new Set([...expanded, id])] : expanded.filter(key => key !== id);
  }

  function choosePane(event: Event) {
    if (event.target !== event.currentTarget) return;
    const pane = panes.find(item => item.id === field(event, 'id'));
    if (pane) setLocation({ ...active, pane: pane.id });
  }

  async function reviewWaitingDecision() {
    if (!wideRail.matches) railOpen = false;
    setLocation({ ...active, pane: 'board' });
    await root.querySelector<Tabs>('aui-tabs')?.updateComplete;
    root.querySelector<HTMLElement>('#workspace-board-heading')?.focus();
  }

  function inspectWorktree(id: string, focus = false) {
    const next = active.repo.worktrees.find(item => item.id === id);
    if (!next) return;
    inspected = next;
    message = '';
    paint();
    if (focus) root.querySelector<HTMLElement>('#worktree-detail-heading')?.focus();
  }

  function openWorktree() {
    if (unavailable(inspected)) return;
    pickerOpen = false;
    setLocation({ ...active, worktree: inspected }, `Opened ${inspected.label} in the sample workspace.`);
    root.querySelector<HTMLElement>('#worktree-toggle')?.focus();
  }

  function identity() {
    const { workspace, repo } = active;
    const savedPane = panes.find(pane => pane.id === workspace.savedPane)?.label;
    return html`<section class="dispatch-identity" aria-label="Current workspace">
      <div class="dispatch-context">
        <h2>${workspace.title}</h2>
        <p>${workspace.task}</p>
        <p class="muted">${workspace.environment} · Saved view: ${savedPane}</p>
      </div>
      <div class="dispatch-switch">
        <aui-user-card .name=${workspace.owner}></aui-user-card>
        <button id="dispatch-workspace-trigger" type="button" aria-haspopup="menu" aria-expanded=${menuOpen}
          @click=${() => { menuOpen = !menuOpen; paint(); }}>Switch workspace</button>
        <aui-menu .open=${menuOpen} .items=${workspaceChoices} label="Switch workspace"
          @aui-menu-item-selected=${(event: Event) => chooseWorkspace(field(event, 'id'))}
          @aui-menu-dismissed=${closeMenu}></aui-menu>
      </div>
      <p class="dispatch-current" aria-label="Current repository and worktree"><strong>${repo.label}</strong>
        <span class="muted">${active.worktree.label} · <code>${active.worktree.ref}</code></span></p>
    </section>`;
  }

  function rail() {
    return html`<aside class="dispatch-rail" aria-label="Projects and repositories">
      <button id="dispatch-rail-toggle" type="button" aria-expanded=${railOpen} aria-controls="dispatch-projects"
        @click=${() => { railOpen = !railOpen; paint(); }}>Projects and repositories</button>
      <div id="dispatch-projects" ?hidden=${!railOpen}>
        <h2 class="dispatch-rail-heading">Projects and repositories</h2>
        <aui-tree-view label="Workspace repositories" .nodes=${dispatchProjects}
          .expandedKeys=${expanded} .selectedKeys=${[active.repo.id]} @aui-tree-view-expand-changed=${expandProject}
          @aui-tree-view-selection-changed=${chooseProject}></aui-tree-view>
        ${active.repo.decision ? html`
          <aui-nav-item label="Waiting decision" chevron @aui-nav-item-activated=${reviewWaitingDecision}></aui-nav-item>
        ` : html``}
      </div>
    </aside>`;
  }

  function picker() {
    const reason = unavailable(inspected);
    const isDirty = inspected.state === 'Dirty';
    const statusTone = { Clean: 'success', Dirty: 'warning', Archived: 'neutral', Held: 'warning' };
    const options = active.repo.worktrees.map(tree => ({ value: tree.id, label: tree.label }));
    const records = active.repo.worktrees.map(tree => ({
      id: tree.id, title: tree.label, kind: tree.state, tone: statusTone[tree.state], meta: tree.ref, note: tree.owner,
    }));
    return html`<details class="dispatch-worktrees" .open=${pickerOpen}
      @toggle=${(event: Event) => {
        if (event.currentTarget instanceof HTMLDetailsElement) pickerOpen = event.currentTarget.open;
      }}>
      <summary id="worktree-toggle">Choose a worktree</summary>
      <div class="dispatch-worktree-picker">
        <aui-select label="Worktree" .options=${options} .value=${inspected.id}
          @aui-select-changed=${(event: Event) => inspectWorktree(field(event, 'value'))}></aui-select>
        <aui-record-list label="Worktrees and ownership" .records=${records}
          @aui-record-list-activated=${(event: Event) => inspectWorktree(field(event, 'id'), true)}></aui-record-list>
        <section class="dispatch-worktree-detail" aria-labelledby="worktree-detail-heading">
          <h2 id="worktree-detail-heading" tabindex="-1">${inspected.label}</h2>
          <aui-status-pill label=${inspected.state} tone=${statusTone[inspected.state]}></aui-status-pill>
          <dl><div><dt>Ref</dt><dd><code>${inspected.ref}</code></dd></div>
            <div><dt>Owner</dt><dd>${inspected.owner}</dd></div></dl>
          ${reason ? html`<p>${reason}</p>` : html``}
          ${isDirty ? html`<p>This worktree has uncommitted changes.</p>` : html``}
          <button type="button" ?disabled=${!!reason} @click=${openWorktree}>Open sample worktree</button>
        </section>
      </div>
    </details>`;
  }

  function paint() {
    render(html`
      ${identity()}
      <p class="dispatch-message" role="status">${message}</p>
      ${tools()}
      <div class="dispatch-columns">
        ${rail()}
        <div class="dispatch-main">
          ${picker()}
          <aui-tabs class="dispatch-tabs" .tabs=${panes} .current=${active.pane} @aui-tab-selected=${choosePane}>
            <div id="dispatch-stage" tabindex="-1" ?hidden=${active.pane !== 'stage'}>
              <div id="layout-controls"></div>
              <div id="workspace" data-workspace-view="list"></div>
              <details class="inspect">
                <summary>Inspect the host layout</summary>
                <pre id="layout-json" tabindex="0"></pre>
              </details>
              <p class="sr-only" id="layout-status" role="status" aria-atomic="true"></p>
            </div>
            <div class="dispatch-panel" ?hidden=${active.pane === 'stage'}>${workspacePanel(active)}</div>
          </aui-tabs>
        </div>
      </div>
    `, root);
    showStage ??= mountStage();
    showStage(active.repo.id, active.workspace.id === 'harbor' ? 'dock-14' : 'dock-21');
  }

  remember();
  paint();
  window.addEventListener('popstate', () => {
    active = readLocation(new URLSearchParams(location.search));
    inspected = active.worktree;
    remember();
    message = '';
    paint();
  });
  wideRail.addEventListener('change', event => {
    railOpen = event.matches;
    paint();
  });
}

const root = document.getElementById('dispatch-workspace');
if (root) mount(root);
