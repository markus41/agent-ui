import { workdayOrders, workdayOwners, workdaySources, workdayStatusLabels } from '../../../examples/mcp-workspace/workday-fixtures.mjs';
import {
  BUSINESS_TASK_STATUSES, businessTaskSchema, type BusinessTask, type BusinessTaskStatus,
} from '../../../packages/core/dist/components/task-editor/task-editor.js';
import type { KanbanColumn } from '../../../packages/core/dist/components/kanban/kanban.js';

const sources = workdaySources;
type Source = keyof typeof sources;

export type WorkOrder = {
  task: BusinessTask;
  source: Source;
};

export type WorkChange =
  | { kind: 'edit'; before: WorkOrder; after: BusinessTask }
  | { kind: 'delete'; before: WorkOrder };

export const initialOrders: readonly WorkOrder[] = workdayOrders.map(({ source, task }) => ({
  source,
  task: businessTaskSchema.parse(task),
}));
export const owners = workdayOwners;

export const statusLabel: Record<BusinessTaskStatus, string> = workdayStatusLabels;

export const sourceFor = (order: WorkOrder) => sources[order.source];

export function ownerName(order: WorkOrder, id: string | null) {
  if (order.source === 'relay') return 'Unknown';
  return owners.find(item => item.id === id)?.label ?? 'Unassigned';
}

export function boardColumns(orders: readonly WorkOrder[], collapsed: ReadonlySet<string>): KanbanColumn[] {
  return BUSINESS_TASK_STATUSES.map(id => ({
    id, title: statusLabel[id], collapsed: collapsed.has(id),
    cards: orders.filter(order => order.task.status === id).map(order => ({
      id: order.task.id, title: order.task.title, label: sourceFor(order).label,
      statusLabel: order.source === 'relay' ? 'Status unavailable' : statusLabel[id],
      facts: [
        { id: 'account', label: 'Account', value: sourceFor(order).account },
        { id: 'owner', label: 'Owner', value: ownerName(order, order.task.ownerId) },
        { id: 'actions', label: 'Access', value: sourceFor(order).canEdit ? 'Edit or delete' : 'Read only' },
      ],
    })),
  }));
}

export function changedTask(selected: WorkOrder, raw: unknown) {
  const result = businessTaskSchema.safeParse(raw);
  if (!result.success) return;
  const task = result.data;
  if (task.id !== selected.task.id || task.title !== selected.task.title) return;
  if (task.ownerId !== null && !owners.some(owner => owner.id === task.ownerId)) return;
  const before = selected.task.checklist;
  if (task.checklist.length !== before.length) return;
  const unchangedLabels = task.checklist.every((item, i) => item.id === before[i]?.id && item.label === before[i]?.label);
  if (unchangedLabels && JSON.stringify(task) !== JSON.stringify(selected.task)) return task;
}

export function changeHunk(change: WorkChange) {
  const { before } = change;
  const describe = (task: BusinessTask) => [
    task.title,
    'Owner: ' + ownerName(before, task.ownerId),
    'Status: ' + statusLabel[task.status],
    'Due: ' + (task.dueDate ?? 'No due date'),
    ...task.checklist.map(item => (item.completed ? 'Done: ' : 'Open: ') + item.label),
  ].join('\n');
  return {
    key: before.task.id, label: sourceFor(before).label + ' · ' + sourceFor(before).account,
    before: describe(before.task),
    after: change.kind === 'edit' ? describe(change.after) : 'Remove this task and its checklist from the Dispatch Board sample.',
    decision: 'accepted' as const,
  };
}
