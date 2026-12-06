const queues = [
  { value: 'operations', label: 'Operations', count: 12 },
  { value: 'finance', label: 'Finance', count: 4 },
  { value: 'research', label: 'Research', count: 27 },
];

export const initialQueue = queues[0];

export function bindReviewQueue({ team, metric, status }) {
  team.options = queues.map(({ value, label }) => ({ value, label }));
  team.value = initialQueue.value;

  team.addEventListener('aui-select-changed', ({ detail }) => {
    const queue = queues.find(({ value }) => value === detail.value);
    if (!queue) return;
    metric.value = queue.count;
    metric.caption = queue.label;
    status.textContent = `${queue.count} documents awaiting review for ${queue.label}.`;
  });
}
