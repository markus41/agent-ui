import { describe, it, expect } from 'vitest';
import './work-item-card.js';
import { WorkItemCardEntry, type WorkItemCard } from './work-item-card.js';

const facts = [
  { id: 'plan', label: 'Plan', value: 'The Empire Strikes Back' },
  { id: 'bucket', label: 'Bucket', value: 'Monitoring and controlling' },
  { id: 'priority', label: 'Priority', value: 'Medium' },
  { id: 'assigned', label: 'Assigned to', value: 'Markus' },
];

async function mount(props: Partial<WorkItemCard> = {}): Promise<WorkItemCard> {
  const el = document.createElement('aui-work-item-card') as WorkItemCard;
  Object.assign(el, { label: 'Planner task', title: 'Test task', facts, state: 'ready', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('WorkItemCard element', () => {
  it('renders a complete connected-work result as one labelled article', async () => {
    const el = await mount({ statusLabel: 'Not started', note: 'Verify the Planner workflow.' });
    expect(el.shadowRoot?.querySelector('article')?.getAttribute('aria-label')).toBe('Planner task: Test task');
    expect(el.shadowRoot?.querySelectorAll('.fact')).toHaveLength(4);
    expect(el.shadowRoot?.textContent).toContain('Monitoring and controlling');
    expect(el.shadowRoot?.textContent).toContain('Verify the Planner workflow.');
  });

  it('reports only a real verified action', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('button')).toBeNull();
    const seen: string[] = [];
    el.addEventListener('aui-work-item-card-action', (event) => seen.push((event as CustomEvent).detail.title));
    el.actionLabel = 'Open in Planner';
    await el.updateComplete;
    (el.shadowRoot?.querySelector('button') as HTMLButtonElement).click();
    expect(seen).toEqual(['Test task']);
    el.actionDisabled = true;
    await el.updateComplete;
    (el.shadowRoot?.querySelector('button') as HTMLButtonElement).click();
    expect(seen).toEqual(['Test task']);
  });

  it('names fields the source could not establish', async () => {
    const el = await mount({ unavailableFields: ['Creator', 'Notes'] });
    expect(el.shadowRoot?.querySelector('.unavailable')?.textContent).toContain('Creator, Notes');
  });

  it('fails closed on malformed or duplicate facts', async () => {
    const duplicate = await mount({ facts: [facts[0]!, facts[0]!] });
    expect(duplicate.shadowRoot?.textContent).toContain('Could not show this work item');
    const malformed = await mount({ facts: [{ id: '', label: 'Plan', value: 'A' }] });
    expect(malformed.shadowRoot?.textContent).toContain('Could not show this work item');
  });
});

describe('WorkItemCard catalog entry', () => {
  it('declares the typed contract, states, parts and action', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      expect(WorkItemCardEntry.states[state as 'loading']).toBeDefined();
    for (const schema of Object.values(WorkItemCardEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(WorkItemCardEntry.acceptsChildren).toBe(false);
    expect(WorkItemCardEntry.personalization).toBeNull();
    expect(Object.keys(WorkItemCardEntry.events)).toEqual(['ActionActivated']);
    expect(WorkItemCardEntry.parts).toContain('facts');
  });

  it('rejects blank titles and malformed facts at the schema boundary', () => {
    const base = { label: 'Planner task', title: 'Test task', facts, state: 'ready' as const };
    expect(WorkItemCardEntry.props.safeParse(base).success).toBe(true);
    expect(WorkItemCardEntry.props.safeParse({ ...base, title: ' ' }).success).toBe(false);
    expect(WorkItemCardEntry.props.safeParse({ ...base, facts: [{ id: 'x', label: '', value: 'A' }] }).success).toBe(false);
  });
});
