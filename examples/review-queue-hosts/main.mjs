import { render } from 'lit';
import { Effect, Fiber } from 'effect';
import { CATALOG_ID, getCatalog } from '@ahling_dev/agent-ui-core';
import { mountControlled } from '@ahling_dev/agent-ui-core/controlled';
import '@ahling_dev/agent-ui-core/components/stack';
import '@ahling_dev/agent-ui-core/components/select';
import '@ahling_dev/agent-ui-core/components/stat-tile';
import { createA2UIRuntime, toA2UICatalog } from '@ahling_dev/agent-ui-a2ui';

const queues = [
  { value: 'operations', label: 'Operations', count: 12 },
  { value: 'finance', label: 'Finance', count: 4 },
  { value: 'research', label: 'Research', count: 27 },
];
const initial = queues[0];
const options = queues.map(({ value, label }) => ({ value, label }));
const findQueue = (value) => queues.find(queue => queue.value === value);
const metricProps = ({ label, count }) => ({ label: 'Documents awaiting review', value: count, caption: label, state: 'ready' });
const selectProps = (value) => ({ label: 'Review team', options, value, state: 'ready' });

function element(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing review queue element ${id}`);
  return node;
}

function startA2UI() {
  const surfaceId = 'review-queue';
  const target = element('a2ui-mount');
  const feedback = element('wire-status');
  const runtime = createA2UIRuntime({
    catalog: toA2UICatalog(getCatalog()),
    acceptedVersions: ['1.0'],
    actions: {
      'select-team': ({ action }) => {
        const queue = findQueue(action.context.event?.value);
        if (queue) runtime.apply({
          version: '1.0', updateDataModel: { surfaceId, path: '/', value: queue },
        });
      },
    },
  });
  const initialResult = runtime.apply({
    version: '1.0',
    createSurface: {
      surfaceId, catalogId: CATALOG_ID, dataModel: initial,
      components: [
        { id: 'root', component: 'Stack', gap: '3', state: 'ready', children: ['team', 'count'] },
        {
          id: 'team', component: 'Select', ...selectProps(initial.value), value: { '@path': '/value' },
          action: { event: { name: 'select-team' } },
        },
        { id: 'count', component: 'StatTile', ...metricProps(initial), value: { '@path': '/count' }, caption: { '@path': '/label' } },
      ],
    },
  });
  if (!initialResult.ok) throw new Error(`The A2UI review queue could not render: ${JSON.stringify(initialResult.errors)}`);
  const paint = () => render(runtime.renderSurface(surfaceId), target);
  runtime.subscribe(paint);
  paint();

  element('try-unsupported').addEventListener('click', () => {
    const result = runtime.apply({
      version: 'v0.9', updateDataModel: { surfaceId, path: '/count', value: 99 },
    });
    feedback.textContent = result.ok ? 'Unexpected wire version accepted.' : 'Version v0.9 was rejected. The current queue is still open.';
  });
}

function startEffect() {
  const program = Effect.scoped(Effect.gen(function* () {
    const metric = yield* mountControlled('aui-stat-tile', {
      parent: element('effect-result'), props: metricProps(initial),
    });
    const team = yield* mountControlled('aui-select', {
      parent: element('effect-mount'), props: selectProps(initial.value),
      on: {
        'aui-select-changed': ({ detail }) => {
          const queue = findQueue(detail.value);
          if (!queue) return;
          team.update(selectProps(queue.value));
          metric.update(metricProps(queue));
        },
      },
    });
    yield* Effect.never;
  }));
  const fiber = Effect.runFork(program);
  window.addEventListener('pagehide', event => {
    if (!event.persisted) Effect.runFork(Fiber.interrupt(fiber));
  });
}

startA2UI();
startEffect();
