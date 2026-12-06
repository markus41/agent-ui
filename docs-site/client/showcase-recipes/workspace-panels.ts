import { html } from 'lit';
import type { Repository, WorkspaceLocation } from './workspace-location.ts';
import { activityPane } from './workspace-activity.ts';
import { commitPane } from './workspace-commits.ts';
import { resultPane } from './workspace-results.ts';

function board(repo: Repository) {
  return html`<section aria-labelledby="workspace-board-heading">
    <h2 id="workspace-board-heading" tabindex="-1">Board</h2>
    ${repo.decision ? html`
      <p>${repo.decision}</p>
      <a href="../decision-inbox/">Open decision inbox</a>
    ` : html`<p>No decisions are waiting for ${repo.label}.</p>`}
  </section>`;
}

export function workspacePanels(root: HTMLElement, refresh: () => void) {
  const activity = activityPane(root, refresh);
  const commits = commitPane(root, refresh);
  const evidence = resultPane(root, refresh);
  const renderers = { board, activity, commits, evidence };
  return (active: WorkspaceLocation) =>
    active.pane === 'stage' ? html`` : renderers[active.pane](active.repo);
}
