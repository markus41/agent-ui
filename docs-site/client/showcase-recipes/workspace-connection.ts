import { html } from 'lit';
import '../../../packages/core/dist/components/state-panel/state-panel.js';
import '../../../packages/core/dist/components/capability-checklist/capability-checklist.js';
import { connectionSnapshot, connectionStates } from '../../../examples/mcp-workspace/dispatch-home.mjs';
import { eventText, focusControl } from './workspace-browser.ts';

type Connection = keyof typeof connectionStates;

export function workspaceConnection(root: HTMLElement, refresh: () => void) {
  let state: Connection = 'linked';

  function transition(next: Connection) {
    state = next;
    refresh();
    focusControl(root, 'dispatch-connection-heading');
  }

  function remedy(event: Event) {
    if ('remedy' in connectionStates[state] && eventText(event, 'action') === 'pair') transition('waiting');
  }

  function demoAction() {
    if (state === 'waiting') return html`<div class="dispatch-tool-actions">
      <button type="button" @click=${() => transition('healthy')}>Accept in sample host</button>
      <button type="button" @click=${() => transition('denied')}>Deny in sample host</button>
    </div>`;
    if (state === 'healthy') return html`<button type="button" @click=${() => transition('expired')}>Expire sample session</button>`;
    return html``;
  }

  return () => {
    const snapshot = connectionSnapshot(state);
    return html`<section class="dispatch-home-section" aria-labelledby="dispatch-connection-heading">
      <header class="dispatch-tool-header">
        <h2 id="dispatch-connection-heading" tabindex="-1">Review connection</h2>
        <p>Practice pairing with a fictional review host. These controls update only the sample.</p>
      </header>
      <div class="dispatch-connection-grid">
        <aui-state-panel label="Host status" .fields=${snapshot.fields}></aui-state-panel>
        <aui-capability-checklist label="Review access" .items=${snapshot.items}
          @aui-remedy=${remedy}></aui-capability-checklist>
      </div>
      ${demoAction()}
    </section>`;
  };
}
