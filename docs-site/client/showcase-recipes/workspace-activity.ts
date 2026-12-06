import { html } from 'lit';
import '../../../packages/core/dist/components/activity-line/activity-line.js';
import '../../../packages/core/dist/components/output-tray/output-tray.js';
import '../../../packages/core/dist/components/timeline/timeline.js';
import { routeActivity, routeCompletion, routeReview } from '../../../examples/mcp-workspace/dispatch-review.mjs';
import type { Repository } from './workspace-location.ts';
import { eventText, focusControl } from './workspace-browser.ts';

const report = { key: 'route-comparison', title: 'Route board comparison', artifactType: 'HTML report', createdLabel: '09:48' };

export function activityPane(root: HTMLElement, refresh: () => void) {
  let complete = false;
  let reportOpen = false;

  function openReport(event: Event) {
    if (eventText(event, 'key') !== report.key) return;
    reportOpen = true;
    refresh();
    focusControl(root, 'dispatch-activity-report');
  }

  function receiveCompletion() {
    if (complete) return;
    complete = true;
    refresh();
  }

  return (repo: Repository) => html`<section aria-labelledby="workspace-activity-heading">
    <header class="dispatch-tool-header"><h2 id="workspace-activity-heading" tabindex="-1">Activity</h2><p>${repo.activity}</p></header>
    ${repo.id !== 'dispatch-console' ? html`<p>No recorded review run for this repository.</p>` : html`
      <div class="dispatch-tool-actions">
        <button type="button" aria-disabled=${complete} @click=${receiveCompletion}>${complete ? 'Completion received' : 'Receive sample completion'}</button>
        <button type="button" @click=${() => {
          const list = root.querySelector('#dispatch-activity-scroll');
          list?.scrollTo(0, list.scrollHeight);
        }}>Jump to latest</button>
      </div>
      <aui-activity-line activity="Dispatch review" .phase=${complete ? 'succeeded' : 'working'}
        .detail=${complete ? routeCompletion.detail : 'Checking the route board and departure detail.'}></aui-activity-line>
      <div class="dispatch-activity-scroll" id="dispatch-activity-scroll" role="region" tabindex="0" aria-label="Dispatch review activity log">
        <aui-timeline label="Review lifecycle" order="oldest-first"
          .entries=${complete ? [...routeActivity, routeCompletion] : routeActivity}></aui-timeline>
      </div>
      ${complete ? html`
        <aui-output-tray label="Review output" .items=${[report]} @aui-output-item-open-requested=${openReport}></aui-output-tray>
        ${reportOpen ? html`<div class="dispatch-inspection">
          <h3 id="dispatch-activity-report" tabindex="-1">${report.title}</h3>
          <p>Source revision <code>${routeReview.revision}</code></p>
          <a href="../evidence-review/report-route-board.html">Open comparison report</a>
        </div>` : html``}
      ` : html``}
    `}
  </section>`;
}
