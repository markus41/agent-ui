import { html, nothing, render } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/fact-grid/fact-grid.js';
import '../../../packages/core/dist/components/filter-bar/filter-bar.js';
import '../../../packages/core/dist/components/list-row/list-row.js';
import '../../../packages/core/dist/components/select/select.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import { copyText, eventText, focusControl } from './workspace-browser.ts';
import { actions, chooseContext, contexts, dashboardUrl, devicesIn, restoreDashboard, sampleStatus,
  type DashboardDevice } from './device-dashboard-model.ts';

const storageKey = 'aui-sample-device-view';
const tones = { Ready: 'success', Unreachable: 'danger', Stale: 'warning' } as const;

function savedView() {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function mount(root: HTMLElement) {
  let state = restoreDashboard(new URL(location.href), savedView());
  let feedback = '';
  let result = '';
  let handoff = false;

  function update(message = '') {
    const url = dashboardUrl(new URL(location.href), state);
    history.replaceState(history.state, '', url);
    try {
      localStorage.setItem(storageKey, url.search);
    } catch {
      // The current URL still carries the view when storage is unavailable.
    }
    feedback = message;
    result = '';
    paint();
  }

  function changeContext(event: Event) {
    const context = contexts.find(item => item.id === eventText(event, 'id'));
    if (!context) return;
    const old = state.device;
    const device = chooseContext(context, old);
    state = { ...state, context, device };
    update(device === old ? context.label + ' view. Still showing ' + device.label + '.'
      : context.label + ' view. Selected ' + device.label + '.');
  }

  function pickDevice(device: DashboardDevice) {
    state = { ...state, device };
    update('Selected ' + device.label + '.');
    focusControl(root, 'dashboard-device-title');
  }

  function chooseAction(event: Event) {
    const action = actions.find(item => item.id === eventText(event, 'value'));
    if (!action) return;
    state = { ...state, action: action.id };
    update();
  }

  function execute() {
    result = sampleStatus(state.device, state.action);
    paint();
  }

  function machineList() {
    return html`<nav class="device-list" aria-labelledby="dashboard-devices">
      <h2 id="dashboard-devices" tabindex="-1">Devices</h2>
      <ul>${repeat(devicesIn(state.context), device => device.id, device => html`
        <li><aui-list-row row-title=${device.label} meta=${device.location}
          snippet=${device.runtime} row-state=${device.status} tone=${tones[device.status]} .selected=${device.id === state.device.id}
          @aui-list-row-activated=${() => pickDevice(device)}></aui-list-row></li>`)}</ul>
    </nav>`;
  }

  function commands() {
    return html`<section class="device-commands" aria-labelledby="device-command-title">
      <h3 id="device-command-title">Sample command</h3>
      <aui-select label="Command" .value=${state.action}
        .options=${actions.map(action => ({ ...action, value: action.id }))}
        @aui-select-changed=${chooseAction}></aui-select>
      <button type="button" class="primary" @click=${execute}>Run sample command</button>
      <p class="muted">Commands read sample status in this browser.</p>
      <p role="status" class="device-feedback">${result}</p>
    </section>`;
  }

  function handoffPanel() {
    const url = dashboardUrl(new URL(location.href), state).href;
    return html`<section class="device-handoff" aria-labelledby="handoff-title">
      <h3 id="handoff-title">Continue in another browser</h3>
      <p>Use this link when a native handoff is unavailable. It restores the context, device and command.</p>
      <aui-clipboard label="Workspace link" value=${url}
        @aui-clipboard-copy-requested=${(event: Event) => copyText(event, url, root.querySelector('#device-copy-feedback'), 'Workspace link')}></aui-clipboard>
      <p role="status" id="device-copy-feedback"></p>
    </section>`;
  }

  function devicePanel() {
    const { device } = state;
    return html`<section class="device-detail" aria-labelledby="dashboard-device-title">
      <div class="device-title">
        <h2 id="dashboard-device-title" tabindex="-1">${device.label}</h2>
        <aui-status-pill label=${device.status} tone=${tones[device.status]}></aui-status-pill>
      </div>
      <aui-fact-grid label="Device details" .facts=${[
        { id: 'runtime', term: 'Runtime', value: device.runtime },
        { id: 'location', term: 'Location', value: device.location },
        { id: 'last', term: 'Last seen', value: device.lastSeen },
      ]}></aui-fact-grid>
      <a href="../service-health/">Open service health</a>
      ${commands()}
      <button type="button" aria-expanded=${handoff} @click=${() => { handoff = !handoff; paint(); }}>
        ${handoff ? 'Hide browser handoff' : 'Show browser handoff'}
      </button>
      ${handoff ? handoffPanel() : nothing}
    </section>`;
  }

  function paint() {
    render(html`
      <section class="device-context" aria-labelledby="device-context-title">
        <h2 id="device-context-title">Workspace context</h2>
        <aui-filter-bar label="Workspace context" selected=${state.context.id}
          .options=${contexts} .showCounts=${false} @aui-filter-selected=${changeContext}></aui-filter-bar>
        <p>${state.context.priority}</p>
        <p class="device-feedback" role="status">${feedback}</p>
      </section>
      <div class="device-layout" data-density=${state.context.density}>${machineList()}${devicePanel()}</div>
    `, root);
  }
  paint();
}

const root = document.getElementById('device-dashboard');
if (root) mount(root);
