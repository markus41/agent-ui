import { html, nothing, render } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { ChartEntry } from '../../../packages/core/dist/components/chart/chart.js';
import '../../../packages/core/dist/components/drawer/drawer.js';
import '../../../packages/core/dist/components/list-row/list-row.js';
import '../../../packages/core/dist/components/state-panel/state-panel.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import '../../../packages/core/dist/components/timeline/timeline.js';
import { accountRow, capacityChart, capacityWindow } from '../../../examples/mcp-workspace/service-health-fixture.mjs';
import { focusControl } from './workspace-browser.ts';
import { accounts, applyMaintenance, proposeMaintenance, type Maintenance,
  type RecoveryReceipt, type ServiceAccount } from './service-health-model.ts';

const tones = { Ready: 'success', Degraded: 'warning', 'Cooling down': 'neutral' } as const;

function incidentPanel(account: ServiceAccount, receipt: RecoveryReceipt | undefined) {
  const incident = account.incident;
  if (!incident) return nothing;
  const fields = [
    { id: 'failure', path: 'Failure', value: incident.failure },
    { id: 'affected', path: 'Affected', value: receipt ? incident.affected + ' restored' : incident.affected },
    { id: 'available', path: 'Available', value: incident.usable },
    { id: 'last', path: 'Last success', value: receipt?.at ?? incident.lastSuccess },
  ];
  const entries = receipt ? [{
    id: 'restored', title: 'Sample capture worker recovered', at: receipt.at,
    detail: 'New page captures are ready. ' + receipt.available + ' remained available.', tone: 'success',
  }, ...incident.events] : incident.events;
  return html`<aui-state-panel label="Incident scope" .fields=${fields}></aui-state-panel>
    <aui-timeline label="Incident timeline" .entries=${entries}></aui-timeline>
    <a href="../artifact-workbench/#rendered" target="_blank" rel="noopener">Open the accepted report (new tab)</a>`;
}

function mount(root: HTMLElement) {
  let pool = accounts;
  let opened: ServiceAccount['key'] | undefined;
  let proposal: Maintenance | undefined;
  let receipt: RecoveryReceipt | undefined;
  let selection = '';

  function open(key: string) {
    opened = key;
    proposal = undefined;
    paint();
  }

  function close() {
    const key = opened;
    opened = undefined;
    proposal = undefined;
    paint();
    if (key) focusControl(root, 'service-' + key);
  }

  function review(account: ServiceAccount) {
    proposal = proposeMaintenance(account);
    paint();
    if (proposal) focusControl(root, 'maintenance-title');
  }

  function cancel() {
    proposal = undefined;
    paint();
    focusControl(root, 'review-maintenance');
  }

  function confirm() {
    if (!proposal || proposal.accountKey !== opened) return;
    const result = applyMaintenance(pool, proposal);
    if (!result) return;
    pool = result.pool;
    receipt = result.receipt;
    proposal = undefined;
    paint();
    focusControl(root, 'maintenance-receipt');
  }

  function inspectPoint(event: Event) {
    const data = ChartEntry.events.SelectionRequested.detail.safeParse(event instanceof CustomEvent ? event.detail : undefined);
    if (!data.success || data.data.kind !== 'point' || data.data.value === undefined || !data.data.category) return;
    const kind = (data.data.categoryIndex ?? 0) < 3 ? 'Observed' : 'Forecast';
    selection = kind + ' at ' + data.data.category + ' UTC · ' + data.data.value + ' active runs.';
    paint();
  }

  function accountList() {
    return html`<section aria-labelledby="service-accounts-title">
      <h2 id="service-accounts-title">Service accounts</h2>
      <ul class="service-accounts">${repeat(pool, account => account.key, account => {
        const row = accountRow(account);
        return html`<li><aui-list-row id=${'service-' + account.key} row-title=${row.title} meta=${row.meta}
          snippet=${row.snippet} row-state=${row.rowState} tone=${tones[account.lifecycle]}
          @aui-list-row-activated=${() => open(account.key)}></aui-list-row></li>`;
      })}</ul>
    </section>`;
  }

  function maintenanceReview(request: Maintenance) {
    return html`<section class="service-maintenance" aria-labelledby="maintenance-title">
      <h3 id="maintenance-title" tabindex="-1">Review recovery</h3>
      <p>${request.recovery} for ${pool.find(item => item.key === request.accountKey)?.label}. This request is limited to ${request.affected.toLowerCase()}.</p>
      <div class="workday-actions">
        <button type="button" @click=${cancel}>Cancel recovery</button>
        <button type="button" class="primary" @click=${confirm}>Confirm sample recovery</button>
      </div>
    </section>`;
  }

  function drawerBody(account: ServiceAccount) {
    const recovery = receipt?.accountKey === account.key ? receipt : undefined;
    return html`<div class="service-incident">
      <aui-status-pill label=${account.lifecycle} tone=${tones[account.lifecycle]}></aui-status-pill>
      ${account.incident ? incidentPanel(account, recovery) : html`<p>${account.provider} · ${account.trend}.</p><p>No open incident.</p>`}
      ${recovery ? html`<p role="status" id="maintenance-receipt" tabindex="-1">
        Recovery recorded at ${recovery.at}. ${recovery.available} stayed available.</p>` : nothing}
      ${proposal ? maintenanceReview(proposal) : nothing}
      ${account.lifecycle === 'Degraded' && !proposal ? html`<button id="review-maintenance" type="button" @click=${() => review(account)}>
        Review recovery request
      </button>` : nothing}
    </div>`;
  }

  function paint() {
    const account = pool.find(item => item.key === opened);
    const active = pool.reduce((total, item) => total + item.running, 0);
    const degraded = pool.filter(item => item.lifecycle === 'Degraded').length;
    const cooldown = pool.filter(item => item.lifecycle === 'Cooling down').length;
    render(html`
      <dl class="service-pool" aria-label="Review pool status">
        <div><dt>Active runs</dt><dd>${active}</dd></div>
        <div><dt>Degraded</dt><dd>${degraded}</dd></div>
        <div><dt>Cooling down</dt><dd>${cooldown}</dd></div>
      </dl>
      <div class="service-console-layout">
        ${accountList()}
        <section class="service-capacity" aria-labelledby="service-chart-title">
          <h2 id="service-chart-title">Capacity and forecast</h2>
          <aui-chart kind=${capacityChart.kind} label=${capacityChart.label} note=${capacityChart.note}
            .categories=${capacityChart.categories} .series=${capacityChart.series} .referenceLines=${capacityChart.referenceLines}
            @aui-chart-selection-requested=${inspectPoint}></aui-chart>
          <p>${capacityWindow.summary}</p>
          <p class="service-chart-selection" role="status">${selection}</p>
        </section>
      </div>
      <aui-drawer heading=${account?.label ?? 'Service account'} .open=${Boolean(account)} dismissible @aui-drawer-dismissed=${close}>
        ${account ? drawerBody(account) : nothing}
      </aui-drawer>`, root);
  }
  paint();
}

const root = document.getElementById('service-console');
if (root) mount(root);
