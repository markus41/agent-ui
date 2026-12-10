import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './task-list.js';
import { TASK_TEXT_LIMITS, TaskListEntry, type AgentTask, type TaskList } from './task-list.js';

afterEach(() => clearLocaleContext(document));

const TASKS: AgentTask[] = [
  { id: 'plan', title: 'Plan the release', status: 'completed', assignee: 'Planner', progress: 100 },
  { id: 'verify', title: 'Verify the candidate', description: 'Check exact evidence.', status: 'current', assignee: 'Reviewer', progress: 50 },
  { id: 'publish', title: 'Publish artifacts', status: 'pending' },
];

async function mount(props: Partial<TaskList> = {}): Promise<TaskList> {
  const el = document.createElement('aui-task-list') as TaskList;
  Object.assign(el, { label: 'Release work', tasks: TASKS, current: 'verify', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('TaskList element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders structured host tasks as a semantic ordered list', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('ol.tasks')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('li.task')).toHaveLength(3);
    expect(el.shadowRoot?.textContent).toContain('Assigned to Reviewer');
  });

  it('lets current win over stale statuses and marks exactly one task current', async () => {
    const el = await mount({ current: 'publish' });
    const tasks = [...(el.shadowRoot?.querySelectorAll<HTMLElement>('.task') ?? [])];
    expect(tasks.map((task) => task.dataset.status)).toEqual(['completed', 'pending', 'current']);
    expect(tasks.filter((task) => task.getAttribute('aria-current') === 'step')).toHaveLength(1);
  });

  it('exposes known progress accessibly and does not invent unknown progress', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelectorAll('[role="progressbar"]')).toHaveLength(2);
    expect(el.shadowRoot?.querySelector('[aria-valuenow="50"]')).not.toBeNull();
  });

  it('does not announce initial or non-streaming data, then announces only fresh streaming changes', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');
    el.tasks = TASKS.map((task) => task.id === 'verify' ? { ...task, progress: 75 } : task);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('Task update: Verify the candidate, In progress, assigned to Reviewer, 75% complete.');

    el.state = 'ready';
    el.tasks = TASKS.map((task) => task.id === 'verify' ? { ...task, progress: 90 } : task);
    await el.updateComplete;
    el.state = 'streaming';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');
  });

  it('bounds large plans around the active task and names omitted host context', async () => {
    const tasks: readonly AgentTask[] = Object.freeze(
      Array.from({ length: 1_005 }, (_, index): AgentTask => Object.freeze({
        id: `task-${index}`,
        title: `Task ${index}`,
      })),
    );
    const el = await mount({ tasks, current: 'task-750' });
    const rendered = [...(el.shadowRoot?.querySelectorAll<HTMLElement>('li.task') ?? [])];

    expect(rendered).toHaveLength(100);
    expect(rendered[0]?.querySelector('.title')?.textContent).toBe('Task 700');
    expect(rendered.at(-1)?.querySelector('.title')?.textContent).toBe('Task 799');
    expect(rendered.some((task) => task.getAttribute('aria-current') === 'step')).toBe(true);
    expect(el.tasks).toBe(tasks);
    expect(el.shadowRoot?.querySelector('.omission-before')?.textContent?.trim()).toBe(
      '700 tasks before this view are not shown.',
    );
    expect(el.shadowRoot?.querySelector('.omission-after')?.textContent?.trim()).toBe(
      '205 tasks after this view are not shown.',
    );
    expect(el.shadowRoot?.querySelector('ol.tasks')?.getAttribute('aria-describedby')).toBe(
      'task-list-omission-before task-list-omission-after',
    );
  });

  it('keys task nodes by stable host identity across reorder', async () => {
    const el = await mount({ current: '' });
    const before = new Map(
      [...(el.shadowRoot?.querySelectorAll<HTMLElement>('li.task') ?? [])].map((task) => [
        task.querySelector('.title')?.textContent,
        task,
      ]),
    );

    el.tasks = [TASKS[2]!, TASKS[0]!, TASKS[1]!];
    await el.updateComplete;
    const after = [...(el.shadowRoot?.querySelectorAll<HTMLElement>('li.task') ?? [])];

    expect(after.map((task) => task.querySelector('.title')?.textContent)).toEqual([
      'Publish artifacts',
      'Plan the release',
      'Verify the candidate',
    ]);
    expect(after[0]).toBe(before.get('Publish artifacts'));
    expect(after[1]).toBe(before.get('Plan the release'));
    expect(after[2]).toBe(before.get('Verify the candidate'));
  });

  it('retains one live region and announces bounded updates outside the rendered window', async () => {
    const tasks = Array.from({ length: 205 }, (_, index): AgentTask => ({
      id: `task-${index}`,
      title: `Task ${index}`,
      progress: 0,
    }));
    const el = await mount({ tasks, current: 'task-150', state: 'streaming' });
    const liveRegion = el.shadowRoot?.querySelector('.announcement');

    el.tasks = tasks.map((task, index) => index < 5 ? { ...task, progress: 1 } : task);
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('.announcement')).toBe(liveRegion);
    expect(liveRegion?.textContent).toBe(
      'Task update: Task 0, Pending, 1% complete. ' +
      'Task update: Task 1, Pending, 1% complete. ' +
      'Task update: Task 2, Pending, 1% complete. ' +
      '2 more task updates were received.',
    );
    expect(
      [...(el.shadowRoot?.querySelectorAll('.title') ?? [])].map((title) => title.textContent),
    ).not.toContain('Task 0');
  });

  it('bounds host task copy in the DOM without changing the host task values', async () => {
    const task: AgentTask = {
      id: 'large',
      title: `Title ${'t'.repeat(TASK_TEXT_LIMITS.title)} tail`,
      description: `Description ${'d'.repeat(TASK_TEXT_LIMITS.description)} tail`,
      assignee: `Owner ${'a'.repeat(TASK_TEXT_LIMITS.assignee)} tail`,
      progress: 20,
    };
    const tasks = Object.freeze([Object.freeze(task)]);
    const el = await mount({ tasks, current: 'large' });

    const renderedTitle = el.shadowRoot?.querySelector('.title')?.textContent ?? '';
    const renderedDescription = el.shadowRoot?.querySelector('.description')?.textContent ?? '';
    const renderedAssignee = el.shadowRoot?.querySelector('.assignee')?.textContent ?? '';
    const progressLabel = el.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-label') ?? '';

    expect(renderedTitle).toHaveLength(TASK_TEXT_LIMITS.title);
    expect(renderedDescription).toHaveLength(TASK_TEXT_LIMITS.description);
    expect(renderedAssignee).toHaveLength('Assigned to '.length + TASK_TEXT_LIMITS.assignee);
    expect(renderedTitle.endsWith('…')).toBe(true);
    expect(renderedDescription.endsWith('…')).toBe(true);
    expect(renderedAssignee.endsWith('…')).toBe(true);
    expect(progressLabel).toBe(`${renderedTitle} progress`);
    expect(el.tasks).toBe(tasks);
    expect(el.tasks[0]).toBe(task);
    expect(task.title.endsWith(' tail')).toBe(true);
  });

  it('snapshots and announces only bounded task copy', async () => {
    const title = `Task ${'t'.repeat(TASK_TEXT_LIMITS.title)} hidden-a`;
    const description = `Detail ${'d'.repeat(TASK_TEXT_LIMITS.description)} hidden-a`;
    const assignee = `Owner ${'a'.repeat(TASK_TEXT_LIMITS.assignee)} hidden-a`;
    const el = await mount({
      tasks: [{ id: 'large', title, description, assignee }],
      current: 'large',
      state: 'streaming',
    });

    el.tasks = [{
      id: 'large',
      title: title.replace('hidden-a', 'hidden-b'),
      description: description.replace('hidden-a', 'hidden-b'),
      assignee: assignee.replace('hidden-a', 'hidden-b'),
    }];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');

    el.tasks = [{
      id: 'large',
      title: `Changed ${title}`,
      description,
      assignee: `Changed ${assignee}`,
    }];
    await el.updateComplete;
    const announcement = el.shadowRoot?.querySelector('.announcement')?.textContent ?? '';
    expect(announcement).toContain(`Task update: Changed Task `);
    expect(announcement).toContain(', assigned to Changed Owner ');
    expect(announcement).not.toContain('hidden-a');
    expect(announcement).not.toContain('hidden-b');
    expect(announcement.length).toBeLessThanOrEqual(
      'Task update: '.length + TASK_TEXT_LIMITS.title + ', In progress'.length +
      ', assigned to '.length + TASK_TEXT_LIMITS.assignee + '.'.length,
    );
  });

  it('renders designed states and rejects malformed, duplicate, or inconsistent tasks', async () => {
    expect((await mount({ tasks: [], current: '' })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    const duplicate = await mount({ tasks: [TASKS[0]!, TASKS[0]!], current: '' });
    expect(duplicate.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const multiple = await mount({ tasks: [{ id: 'a', title: 'A', status: 'current' }, { id: 'b', title: 'B', status: 'current' }], current: '' });
    expect(multiple.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

    const malformed = await mount({ tasks: [null] as unknown as AgentTask[], current: '' });
    expect(malformed.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

    const wrongCollection = await mount({ tasks: null as unknown as AgentTask[], current: '' });
    expect(wrongCollection.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('is display-only and has no controls or side-effect events', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
    expect(TaskListEntry.events).toEqual({});
  });

  it('localizes task metadata, progress accessibility, states, and fresh announcements', async () => {
    setLocaleContext(document, {
      messages: ({ id, values, defaultMessage }) => ({
        'taskList.status.current': 'Läuft',
        'taskList.assignedTo': `Zugewiesen: ${values['assignee']}`,
        'taskList.progressComplete': `${values['progress']} Prozent fertig`,
        'taskList.progressLabel': `Fortschritt: ${values['title']}`,
        'taskList.announcement.updateWithAssigneeAndProgress':
          `Aktualisiert: ${values['title']} / ${values['status']} / ${values['assignee']} / ${values['progress']}.`,
        'taskList.state.empty.title': 'Lokale leere Aufgaben',
        'taskList.state.empty.detail': 'Lokales leeres Detail',
        'taskList.state.empty.action': 'Lokale Planaktion',
      }[id] ?? defaultMessage),
    });

    const el = await mount({ state: 'streaming' });
    const current = el.shadowRoot?.querySelector('[data-status="current"]');
    expect(current?.querySelector('.status')?.textContent).toBe('Läuft');
    expect(current?.querySelector('.assignee')?.textContent).toBe('Zugewiesen: Reviewer');
    expect(current?.querySelector('.progress-label')?.textContent).toBe('50 Prozent fertig');
    expect(current?.querySelector('[role="progressbar"]')?.getAttribute('aria-label')).toBe(
      'Fortschritt: Verify the candidate',
    );

    el.tasks = TASKS.map((task) => task.id === 'verify' ? { ...task, progress: 75 } : task);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe(
      'Aktualisiert: Verify the candidate / Läuft / Reviewer / 75.',
    );

    const empty = await mount({ tasks: [], current: '' });
    expect(empty.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Lokale leere Aufgaben');
    expect(empty.shadowRoot?.querySelector('.state-action')?.textContent).toBe('Lokale Planaktion');
  });
});

describe('TaskList catalog entry', () => {
  it('declares every surface state and describes every prop', () => {
    for (const state of REQUIRED_STATES) expect(TaskListEntry.states[state]).toBeDefined();
    for (const schema of Object.values(TaskListEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('exposes rendered parts and a complete preview without projection', () => {
    expect(TaskListEntry.acceptsChildren).toBe(false);
    expect(TaskListEntry.parts).toContain('progress');
    expect(TaskListEntry.parts).toContain('omission');
    expect(TaskListEntry.preview?.props.tasks).toHaveLength(4);
  });

  it('rejects blank catalog identities and labels', () => {
    const base = { label: 'Work', tasks: [{ id: 'a', title: 'A' }], current: '', state: 'ready' };
    expect(TaskListEntry.props.safeParse({ ...base, label: '   ' }).success).toBe(false);
    expect(TaskListEntry.props.safeParse({ ...base, tasks: [{ id: '', title: 'A' }] }).success).toBe(false);
    expect(TaskListEntry.props.safeParse({ ...base, tasks: [{ id: 'a', title: '' }] }).success).toBe(false);
  });
});


describe('TaskList state design', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('draws the label over three marked rows while loading', async () => {
    const el = await mount({ tasks: [], current: '', state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-row > .sk-circle')).toHaveLength(3);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the tasks already planned with the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelectorAll('li.task')).toHaveLength(3);
    expect(el.shadowRoot?.querySelector('.state-notice .state-dots')).not.toBeNull();
  });

  it('keeps the tasks under offline and marks them stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelectorAll('li.task')).toHaveLength(3);
    expect(el.shadowRoot?.querySelector('.state-notice .state-stale')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('gives the %s state its own glyph', async (state) => {
    const el = await mount({ tasks: [], current: '', state });
    expect(el.shadowRoot?.querySelector('[part~="state-glyph"]')).not.toBeNull();
  });
});
