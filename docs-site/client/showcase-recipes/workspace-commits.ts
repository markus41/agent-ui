import { html } from 'lit';
import '../../../packages/core/dist/components/clipboard/clipboard.js';
import '../../../packages/core/dist/components/list-row/list-row.js';
import type { ListRow } from '../../../packages/core/dist/components/list-row/list-row.js';
import '../../../packages/core/dist/components/record-header/record-header.js';
import type { Repository } from './workspace-location.ts';
import { copyText, focusControl } from './workspace-browser.ts';

type Commit = Repository['commits'][number];

export function commitPane(root: HTMLElement, refresh: () => void) {
  const selection = new Map<string, string>();

  function show(repo: Repository, commit: Commit) {
    selection.set(repo.id, commit.revision);
    refresh();
    focusControl(root, 'dispatch-commit-detail');
  }

  async function back(repo: Repository, commit: Commit) {
    const id = 'dispatch-commit-' + commit.revision;
    selection.delete(repo.id);
    refresh();
    await root.querySelector<ListRow>('#' + CSS.escape(id))?.updateComplete;
    focusControl(root, id);
  }

  function detail(repo: Repository, commit: Commit) {
    return html`<section class="dispatch-inspection" aria-label="Commit detail">
      <button type="button" @click=${() => back(repo, commit)}>Back to commits</button>
      <div id="dispatch-commit-detail" tabindex="-1">
        <aui-record-header record-title=${commit.title} heading-level="3" meta=${`${commit.author} · ${commit.date}`}></aui-record-header>
      </div>
      <aui-clipboard label="commit revision" .value=${commit.revision}
        @aui-clipboard-copy-requested=${(event: Event) => copyText(event, commit.revision, root.querySelector('#dispatch-commit-copy'), 'Revision')}></aui-clipboard>
      <p id="dispatch-commit-copy" class="dispatch-copy-status" role="status"></p>
    </section>`;
  }

  return (repo: Repository) => {
    const commit = repo.commits.find(item => item.revision === selection.get(repo.id));
    return html`<section aria-labelledby="workspace-commits-heading">
      <header class="dispatch-tool-header"><h2 id="workspace-commits-heading" tabindex="-1">Commits</h2></header>
      ${commit ? detail(repo, commit) : html`<ol class="dispatch-commits">${repo.commits.map(item => html`
        <li><aui-list-row id=${'dispatch-commit-' + item.revision} row-title=${item.title}
          .meta=${`${item.revision.slice(0, 7)} · ${item.author}`} .time=${item.date} .datetime=${item.date}
          @aui-list-row-activated=${() => show(repo, item)}></aui-list-row></li>
      `)}</ol>`}
    </section>`;
  };
}
