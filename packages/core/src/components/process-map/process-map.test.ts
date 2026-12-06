import { describe, it, expect } from 'vitest';
import { ProcessMap, ProcessMapEntry } from './process-map.js';

const firstStep = { id: 'receive', label: 'Receive request', source: { id: 'turn-2', label: 'Transcript 0:06' } };
const steps = [firstStep, { id: 'review', label: 'Review request' }];

async function mount(properties: Partial<ProcessMap> = {}) {
  const component = document.createElement('aui-process-map');
  if (!(component instanceof ProcessMap)) throw new Error('ProcessMap did not register');
  Object.assign(component, { label: 'Request review', steps }, properties);
  document.body.replaceChildren(component);
  await component.updateComplete;
  return component;
}

describe('ProcessMap', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ProcessMapEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ProcessMapEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('renders an outline with citations as text until the host enables evidence requests', async () => {
    const component = await mount();
    const root = component.shadowRoot!;
    expect([...root.querySelectorAll('ol li [part="step-title"]')].map(item => item.textContent))
      .toEqual(['Receive request', 'Review request']);
    expect(root.querySelector('p[part="source"]')?.textContent).toBe('Transcript 0:06');
    expect(root.querySelector('button[part="source"]')).toBeNull();
    component.interactive = true;
    await component.updateComplete;
    let requested: unknown;
    component.addEventListener('aui-process-map-source-requested', event => {
      if (event instanceof CustomEvent) requested = event.detail;
    });
    root.querySelector<HTMLButtonElement>('[part="source"]')?.click();
    expect(requested).toEqual({ stepId: 'receive', sourceId: 'turn-2' });
  });

  it('keeps the outline offline with no focusable source buttons', async () => {
    const component = await mount({ interactive: true, state: 'offline' });
    const root = component.shadowRoot!;
    expect(root.querySelectorAll('ol li')).toHaveLength(2);
    expect(root.querySelector('button[part="source"]')).toBeNull();
  });

  it('rejects duplicate identifiers in the catalog and when a host sets a property directly', async () => {
    const repeated = [firstStep, firstStep];
    expect(ProcessMapEntry.props.safeParse({ label: 'Request review', steps: repeated, state: 'ready' }).success).toBe(false);
    const component = await mount({ steps: repeated });
    expect(component.shadowRoot!.querySelector('ol')).toBeNull();
    expect(component.shadowRoot!.textContent).toContain('Could not read this process');
  });
});
