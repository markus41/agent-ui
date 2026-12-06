import { html } from 'lit';
import '../../../packages/core/dist/components/clipboard/clipboard.js';
import '../../../packages/core/dist/components/filter-bar/filter-bar.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import { routeChecks, routeReview, routeSummary } from '../../../examples/mcp-workspace/dispatch-review.mjs';
import type { Repository } from './workspace-location.ts';
import { copyText, eventText, focusControl } from './workspace-browser.ts';

type Finding = (typeof routeChecks)[number];
type Filter = 'all' | 'verified' | 'check';

const options = [
  { id: 'all', label: 'All checks', count: routeChecks.length },
  { id: 'verified', label: 'Verified', count: routeChecks.filter(item => item.state === 'verified').length },
  { id: 'check', label: 'Needs evidence', count: routeChecks.filter(item => item.state === 'check').length },
];

export function resultPane(root: HTMLElement, refresh: () => void) {
  let selected: Finding | undefined;
  let filter: Filter = 'all';

  function selectFilter(event: Event) {
    const id = eventText(event, 'id');
    if (id !== 'all' && id !== 'verified' && id !== 'check') return;
    filter = id;
    selected = undefined;
    refresh();
  }

  function show(finding: Finding) {
    selected = finding;
    refresh();
    focusControl(root, 'dispatch-finding-detail');
  }

  function back(finding: Finding) {
    selected = undefined;
    refresh();
    focusControl(root, 'dispatch-finding-' + finding.id);
  }

  function inspect(finding: Finding) {
    const capture = '../evidence-review/captures/' + finding.evidence;
    return html`<section class="dispatch-inspection" aria-label="Finding evidence">
      <button type="button" @click=${() => back(finding)}>Back to checks</button>
      <h3 id="dispatch-finding-detail" tabindex="-1">${finding.title}</h3>
      <p>${finding.detail}</p>
      <p>Source <code>${routeReview.source}</code> · Revision <code>${routeReview.revision}</code></p>
      ${finding.evidence ? html`
        <figure class="dispatch-source">
          <img src=${capture} alt=${finding.alt} width="800" height="500" loading="lazy">
          <figcaption><a href=${capture}>Open original capture</a></figcaption>
        </figure>
      ` : html`<p>No matching source capture for this revision.</p>`}
    </section>`;
  }

  function rows() {
    const visible = routeChecks.filter(item => filter === 'all' || item.state === filter);
    return html`<ul class="dispatch-findings">${visible.map(finding => html`
      <li><button id=${'dispatch-finding-' + finding.id} type="button" @click=${() => show(finding)}>
        <span>${finding.title}</span>
        <span class="muted">${finding.state === 'verified' ? 'Verified' : 'Needs evidence'}</span>
      </button></li>
    `)}</ul>`;
  }

  const summary = routeSummary();
  return (repo: Repository) => html`<section aria-labelledby="workspace-evidence-heading">
    <header class="dispatch-tool-header"><h2 id="workspace-evidence-heading" tabindex="-1">Evidence</h2></header>
    ${repo.id !== 'dispatch-console' ? html`<p>No evidence has been attached to ${repo.label}.</p>` : html`
      <div class="dispatch-result-heading">
        <h3 id="dispatch-agent-result" tabindex="-1">Agent result</h3>
        <aui-status-pill label="2 of 4 verified" tone="warning"></aui-status-pill>
      </div>
      <p>${routeReview.task}</p>
      <aui-filter-bar label="Review checks" .options=${options} .selected=${filter}
        @aui-filter-selected=${selectFilter}></aui-filter-bar>
      ${selected ? inspect(selected) : rows()}
      <details class="dispatch-summary"><summary>Review summary</summary>
        <aui-clipboard label="review summary" .value=${summary}
          @aui-clipboard-copy-requested=${(event: Event) => copyText(event, summary, root.querySelector('#dispatch-summary-copy'), 'Review summary')}></aui-clipboard>
        <p id="dispatch-summary-copy" class="dispatch-copy-status" role="status"></p>
      </details>
      <a href="../evidence-review/">Open evidence review</a>
    `}
  </section>`;
}
