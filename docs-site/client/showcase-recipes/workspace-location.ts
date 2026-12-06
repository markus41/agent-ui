import { dispatchWorkspaces } from '../../../examples/mcp-workspace/dispatch.mjs';

export const panes = [
  { id: 'stage', label: 'Stage' },
  { id: 'board', label: 'Board' },
  { id: 'activity', label: 'Activity' },
  { id: 'commits', label: 'Commits' },
  { id: 'evidence', label: 'Evidence' },
] as const;

type Pane = (typeof panes)[number]['id'];
export type Workspace = (typeof dispatchWorkspaces)[number];
export type Repository = Workspace['repos'][number];
export type Worktree = Repository['worktrees'][number];
export type WorkspaceLocation = { workspace: Workspace; repo: Repository; pane: Pane; worktree: Worktree };

export function unavailable(worktree: Worktree): string {
  if (worktree.state === 'Archived') return 'This archived worktree can be inspected here.';
  if (worktree.state === 'Held') return `${worktree.owner} holds this worktree. Choose another to open.`;
  return '';
}

export function initialLocation(workspace: Workspace): WorkspaceLocation {
  const repo = workspace.repos[0];
  return { workspace, repo, pane: workspace.savedPane, worktree: repo.worktrees[0] };
}

export function readLocation(query: URLSearchParams): WorkspaceLocation {
  const workspace = dispatchWorkspaces.find(item => item.id === query.get('workspace')) ?? dispatchWorkspaces[0];
  const repo = workspace.repos.find(item => item.id === query.get('repo')) ?? workspace.repos[0];
  const pane = panes.find(item => item.id === query.get('pane'))?.id ?? workspace.savedPane;
  const worktree = repo.worktrees.find(item => item.id === query.get('worktree') && !unavailable(item)) ?? repo.worktrees[0];
  return { workspace, repo, pane, worktree };
}

export function locationHref(active: WorkspaceLocation): string {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries({
    workspace: active.workspace.id, repo: active.repo.id, pane: active.pane, worktree: active.worktree.id,
  })) url.searchParams.set(key, value);
  return url.href;
}
