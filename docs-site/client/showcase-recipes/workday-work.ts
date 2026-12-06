import { html, nothing, render } from 'lit';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/change-preview/change-preview.js';
import '../../../packages/core/dist/components/decision-card/decision-card.js';
import { Drawer } from '../../../packages/core/dist/components/drawer/drawer.js';
import '../../../packages/core/dist/components/kanban/kanban.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import { BUSINESS_TASK_STATUSES } from '../../../packages/core/dist/components/task-editor/task-editor.js';
import { eventText } from './workspace-browser.ts';
import { boardColumns, changedTask, changeHunk, initialOrders, owners, sourceFor, type WorkChange, type WorkOrder } from './workday-work-model.ts';

function confirmation(change: WorkChange, close: () => void, commit: (change: WorkChange) => void) {
  const deletion = change.kind === 'delete';
  return html`<aui-decision-card .summary=${change.before.task.title}
    .question=${deletion ? 'Delete this task and its checklist?' : 'Save these changes to the sample task?'}
    .tone=${deletion ? 'destructive' : 'neutral'}>
    <aui-change-preview slot="preview" label="Exact task change" .hunks=${[changeHunk(change)]} disabled></aui-change-preview>
    <div slot="actions" class="workday-actions">
      <button type="button" @click=${close}>Cancel</button>
      <button type="button" class="primary" @click=${() => commit(change)}>
        ${deletion ? 'Delete sample task' : 'Save sample change'}
      </button>
    </div>
  </aui-decision-card>`;
}

export function mountWork(root: HTMLElement) {
  let orders = initialOrders;
  let selectedId = initialOrders[0]?.task.id ?? '';
  let proposed: WorkChange | undefined;
  let receipt = '';
  const collapsed = new Set<string>();
  const byId = (id: string) => orders.find(order => order.task.id === id);
  const focusReceipt = () => root.querySelector<HTMLElement>('#workday-work-receipt')?.focus();

  async function focusAfterReview(id: string) {
    const drawer = root.querySelector('aui-drawer');
    if (drawer instanceof Drawer) await drawer.updateComplete;
    root.querySelector<HTMLElement>('#' + id)?.focus();
  }

  function cancel() {
    proposed = undefined;
    paint();
    void focusAfterReview('workday-task-heading');
  }

  function commit(change: WorkChange) {
    if (change !== proposed || byId(change.before.task.id) !== change.before) return;
    if (change.kind === 'edit') {
      orders = orders.map(order => order === change.before ? { ...order, task: change.after } : order);
      receipt = change.after.title + ' was updated on the sample Dispatch Board.';
    } else {
      orders = orders.filter(order => order !== change.before);
      selectedId = orders[0]?.task.id ?? '';
      receipt = change.before.task.title + ' was deleted from the sample Dispatch Board.';
    }
    proposed = undefined;
    paint();
    void focusAfterReview('workday-work-receipt');
  }

  function open(change: WorkChange) {
    if (proposed || !sourceFor(change.before).canEdit) return;
    proposed = change;
    receipt = '';
    paint();
  }

  function requestEditorChange(event: Event, order: WorkOrder) {
    if (!(event instanceof CustomEvent) || order.task.id !== selectedId) return;
    const task = changedTask(order, event.detail?.task);
    if (task) open({ kind: 'edit', before: order, after: task });
  }

  function requestMove(event: Event) {
    if (proposed) return;
    const order = byId(eventText(event, 'cardId'));
    const status = BUSINESS_TASK_STATUSES.find(item => item === eventText(event, 'toColumn'));
    if (!order || !status || order.task.status !== eventText(event, 'fromColumn') || order.task.status === status) return;
    if (sourceFor(order).canEdit) {
      selectedId = order.task.id;
      open({ kind: 'edit', before: order, after: { ...order.task, status } });
      return;
    }
    receipt = sourceFor(order).label + ' is read only. The task stayed in its original column.';
    paint();
    focusReceipt();
  }

  function toggleColumn(event: Event) {
    const id = eventText(event, 'columnId');
    if (!BUSINESS_TASK_STATUSES.some(status => status === id)) return;
    if (collapsed.has(id)) collapsed.delete(id);
    else collapsed.add(id);
    paint();
  }

  function selectTask(event: Event) {
    if (!(event.currentTarget instanceof HTMLSelectElement) || !byId(event.currentTarget.value)) return;
    selectedId = event.currentTarget.value;
    receipt = '';
    paint();
  }

  function taskPanel(order: WorkOrder) {
    const source = sourceFor(order);
    return html`<section aria-labelledby="workday-task-heading" class="workday-task">
      <h3 id="workday-task-heading" tabindex="-1">Task details</h3>
      <label>Task
        <select @change=${selectTask}>
          ${repeat(orders, item => item.task.id, item => html`
            <option value=${item.task.id} .selected=${live(item.task.id === selectedId)}>${item.task.title}</option>`)}
        </select>
      </label>
      <div class="workday-actions"><p>${source.label} · ${source.account}</p>
        <aui-status-pill .label=${source.canEdit ? 'Can edit' : order.source === 'relay' ? 'Status unavailable' : 'Read only'}></aui-status-pill></div>
      ${source.canEdit ? html`<aui-task-editor .board=${{ label: source.label, tasks: [order.task] }} .owners=${owners} .selectedTaskId=${selectedId}
        @aui-task-editor-change-requested=${(event: Event) => requestEditorChange(event, order)}></aui-task-editor>
        <button type="button" @click=${() => open({ kind: 'delete', before: order })}>Review deletion</button>`
        : html`<p>Open this task in ${source.label} to request a change.</p>`}
    </section>`;
  }

  function paint() {
    const selected = byId(selectedId);
    render(html`<section aria-labelledby="workday-work-title">
      <h2 id="workday-work-title">Work across systems</h2>
      <p class="muted">You can move tasks from Dispatch Board. Other sources are read only.</p>
      <p id="workday-work-receipt" role="status" tabindex="-1">${receipt}</p>
      <aui-kanban label="Dispatch work board" .columns=${boardColumns(orders, collapsed)}
        @aui-kanban-card-move-requested=${requestMove} @aui-kanban-column-toggle-requested=${toggleColumn}></aui-kanban>
      ${selected ? taskPanel(selected) : nothing}
      <aui-drawer heading="Review task change" .open=${Boolean(proposed)} dismissible @aui-drawer-dismissed=${cancel}>
        ${proposed ? confirmation(proposed, cancel, commit) : nothing}
      </aui-drawer>
    </section>`, root);
  }

  paint();
}
