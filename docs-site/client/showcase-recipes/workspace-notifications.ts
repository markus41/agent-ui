import { html, nothing } from 'lit';
import '../../../packages/core/dist/components/banner/banner.js';
import '../../../packages/core/dist/components/toast/toast.js';
import '../../../packages/core/dist/components/user-card/user-card.js';
import { completionNotice, initialNotices, notificationSources } from '../../../examples/mcp-workspace/dispatch-home.mjs';
import { focusControl } from './workspace-browser.ts';

type Notice = (typeof initialNotices)[number];
type Target = Notice['target'];

const actions: Record<Target, string> = {
  activity: 'Open Activity',
  evidence: 'Open Evidence',
  connection: 'Review connection',
};

export function workspaceNotifications(root: HTMLElement, refresh: () => void, navigate: (target: Target) => void) {
  let notices = [...initialNotices];
  let received = false;
  let toastVisible = false;

  function receive() {
    if (received) return;
    received = true;
    notices = [completionNotice, ...notices];
    toastVisible = true;
    refresh();
  }

  function dismissToast() {
    toastVisible = false;
    refresh();
    focusControl(root, 'dispatch-notice-receive');
  }

  function dismissNotice(notice: Notice) {
    notices = notices.filter(item => item.id !== notice.id);
    if (notice.id === completionNotice.id) toastVisible = false;
    refresh();
    focusControl(root, 'dispatch-notifications-heading');
  }

  function follow(target: Target) {
    toastVisible = false;
    navigate(target);
  }

  function entry(notice: Notice) {
    return html`<li class="dispatch-notice">
      <header class="dispatch-notice-title"><h4>${notice.title}</h4><p class="muted">${notice.elapsed}</p></header>
      <aui-banner .message=${notice.detail} .tone=${notice.tone} .actionLabel=${actions[notice.target]} dismissible
        @aui-banner-action-activated=${() => follow(notice.target)}
        @aui-banner-dismissed=${() => dismissNotice(notice)}></aui-banner>
    </li>`;
  }

  function group(source: (typeof notificationSources)[number]) {
    const items = notices.filter(item => item.source === source.id);
    if (items.length === 0) return nothing;
    const heading = 'dispatch-notice-' + source.id;
    return html`<section class="dispatch-notice-group" aria-labelledby=${heading}>
      <header class="dispatch-notice-header">
        <h3 id=${heading}>${source.label} <span class="muted">(${items.length})</span></h3>
        <aui-user-card .name=${source.name}></aui-user-card>
      </header>
      <ul>${items.map(entry)}</ul>
    </section>`;
  }

  return {
    count: () => notices.length,
    panel: () => html`<section class="dispatch-home-section" aria-labelledby="dispatch-notifications-heading">
      <header class="dispatch-tool-header">
        <h2 id="dispatch-notifications-heading" tabindex="-1">Notifications</h2>
      </header>
      <button id="dispatch-notice-receive" type="button" aria-disabled=${received} @click=${receive}>
        ${received ? 'Sample notification received' : 'Receive sample notification'}
      </button>
      ${toastVisible ? html`<aui-toast .message=${completionNotice.title} tone="success" action-label="Open Activity" dismissible
        @aui-toast-action-activated=${() => follow('activity')} @aui-toast-dismissed=${dismissToast}></aui-toast>` : nothing}
      ${notices.length > 0 ? notificationSources.map(group) : html`<p>You're caught up.</p>`}
    </section>`,
  };
}
