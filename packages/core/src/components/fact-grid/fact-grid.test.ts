import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './fact-grid.js';
import { FactGridEntry, type FactGridItem, type FactGrid } from './fact-grid.js';

const FACTS: FactGridItem[] = [
  { id: 'plan', term: 'Plan', value: 'Pro' },
  { id: 'seats', term: 'Seats purchased', value: '12' },
  { id: 'interval', term: 'Billing interval', value: 'Monthly', note: 'Renews Sep 1' },
];

async function mount(props: Partial<FactGrid> = {}): Promise<FactGrid> {
  const el = document.createElement('aui-fact-grid') as FactGrid;
  Object.assign(el, { label: 'Subscription details', facts: FACTS, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('FactGrid element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders every fact as a term/value pair, in order', async () => {
    const el = await mount();
    const terms = [...(el.shadowRoot?.querySelectorAll('dt.term') ?? [])].map((n) => n.textContent);
    const values = [...(el.shadowRoot?.querySelectorAll('.value-text') ?? [])].map((n) => n.textContent);
    expect(terms).toEqual(['Plan', 'Seats purchased', 'Billing interval']);
    expect(values).toEqual(['Pro', '12', 'Monthly']);
    expect(el.shadowRoot?.querySelector('.note')?.textContent).toBe('Renews Sep 1');
  });

  it('renders designed states and rejects malformed, duplicate, or non-array facts', async () => {
    expect((await mount({ facts: [] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    const duplicate = await mount({ facts: [FACTS[0]!, FACTS[0]!] });
    expect(duplicate.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const malformed = await mount({ facts: [null] as unknown as FactGridItem[] });
    expect(malformed.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const wrongCollection = await mount({ facts: null as unknown as FactGridItem[] });
    expect(wrongCollection.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('treats a claimed-ready but blank label as an error, not a silent unlabelled group', async () => {
    const el = await mount({ label: '   ' });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('renders the designed loading/streaming/offline states via the shared state block', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
    }
  });

  it('draws term-and-value pairs while loading, not three generic lines', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    // Three rows of two: the term and the value the grid lays out side by side.
    expect(skeleton?.querySelectorAll('.sk-row').length).toBe(3);
    expect(skeleton?.querySelectorAll('.sk-row > .sk-line').length).toBe(6);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the facts that have arrived while streaming, under the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelectorAll('.fact').length).toBe(FACTS.length);
    const block = el.shadowRoot?.querySelector('.state');
    expect(block?.getAttribute('data-kind')).toBe('streaming');
    expect(block?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps the last facts received when offline and marks them stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelectorAll('.fact').length).toBe(FACTS.length);
    expect(el.shadowRoot?.querySelector('.value')?.textContent?.trim()).toContain('Pro');
    const block = el.shadowRoot?.querySelector('.state');
    expect(block?.getAttribute('data-kind')).toBe('offline');
    expect(block?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('does not let ids that differ only by whitespace bypass the duplicate check', async () => {
    const el = await mount({ facts: [{ id: 'a', term: 'A', value: '1' }, { id: ' a ', term: 'A2', value: '2' }] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('accepts note: null as no note, and rejects a blank-but-present note as malformed', async () => {
    const withNull = await mount({ facts: [{ id: 'a', term: 'A', value: '1', note: null }] as unknown as FactGridItem[] });
    expect(withNull.shadowRoot?.querySelector('.state')).toBeNull();
    expect(withNull.shadowRoot?.querySelector('.note')).toBeNull();

    const withBlank = await mount({ facts: [{ id: 'a', term: 'A', value: '1', note: '   ' }] });
    expect(withBlank.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('is display-only and has no controls or side-effect events', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
    expect(FactGridEntry.events).toEqual({});
  });

  it('bounds direct fact collections and text before they reach the DOM', async () => {
    const tooMany = Array.from({ length: 101 }, (_, index) => ({
      id: String(index),
      term: `Term ${index}`,
      value: String(index),
    }));
    expect((await mount({ facts: tooMany })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

    const oversized = 'x'.repeat(513);
    const value = await mount({ facts: [{ id: 'a', term: 'A', value: oversized }] });
    expect(value.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(value.shadowRoot?.textContent).not.toContain(oversized);
  });

  it('keeps its polite live region stable across ready value updates', async () => {
    const el = await mount();
    const region = el.shadowRoot?.querySelector('.facts');
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.getAttribute('aria-atomic')).toBe('false');

    el.facts = [{ id: 'plan', term: 'Plan', value: 'Enterprise' }];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.facts')).toBe(region);
    expect(el.shadowRoot?.querySelector('.value-text')?.textContent).toBe('Enterprise');
  });

  it('removes both fact and state live regions when announcements are delegated', async () => {
    const el = await mount({ liveRegionMode: 'delegated' });
    expect(el.shadowRoot?.querySelector('.facts')?.hasAttribute('aria-live')).toBe(false);
    expect(el.shadowRoot?.querySelector('.facts')?.hasAttribute('aria-atomic')).toBe(false);
    expect(el.shadowRoot?.querySelectorAll('[role="status"], [role="alert"], [aria-live]')).toHaveLength(0);

    el.state = 'error';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(el.shadowRoot?.querySelectorAll('[role="status"], [role="alert"], [aria-live]')).toHaveLength(0);
  });

  it('lets every host-authored fact string establish its own bidi direction', async () => {
    const el = await mount({ facts: [{ id: 'a', term: 'الخطة', value: 'احترافي', note: 'شهري' }] });
    for (const selector of ['.term', '.value-text', '.note']) {
      expect(el.shadowRoot?.querySelector(selector)?.getAttribute('dir')).toBe('auto');
    }
  });
});

describe('FactGrid catalog entry', () => {
  it('declares every surface state and describes every prop', () => {
    for (const state of REQUIRED_STATES) expect(FactGridEntry.states[state]).toBeDefined();
    for (const schema of Object.values(FactGridEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('exposes rendered parts and a complete preview without projection', () => {
    expect(FactGridEntry.acceptsChildren).toBe(false);
    expect(FactGridEntry.parts).toContain('fact');
    expect(FactGridEntry.preview?.props.facts).toHaveLength(3);
    expect(FactGridEntry.elementProperties).toContainEqual(expect.objectContaining({
      name: 'liveRegionMode',
      kind: 'string',
    }));
  });

  it('rejects blank catalog identities and labels', () => {
    const base = { label: 'Facts', facts: [{ id: 'a', term: 'A', value: 'B' }], state: 'ready' };
    expect(FactGridEntry.props.safeParse({ ...base, label: '   ' }).success).toBe(false);
    expect(FactGridEntry.props.safeParse({ ...base, facts: [{ id: '', term: 'A', value: 'B' }] }).success).toBe(false);
    expect(FactGridEntry.props.safeParse({ ...base, facts: [{ id: 'a', term: '', value: 'B' }] }).success).toBe(false);
    expect(FactGridEntry.props.safeParse({ ...base, facts: [{ id: 'a', term: 'A', value: '' }] }).success).toBe(false);
  });

  it('rejects aggregate and text payloads beyond the rendering bounds', () => {
    const fact = { id: 'a', term: 'A', value: 'B' };
    const base = { label: 'Facts', facts: [fact], state: 'ready' };
    expect(FactGridEntry.props.safeParse({ ...base, label: 'x'.repeat(161) }).success).toBe(false);
    expect(FactGridEntry.props.safeParse({ ...base, facts: Array(101).fill(fact) }).success).toBe(false);
    expect(FactGridEntry.props.safeParse({ ...base, facts: [{ ...fact, id: 'x'.repeat(129) }] }).success).toBe(false);
    expect(FactGridEntry.props.safeParse({ ...base, facts: [{ ...fact, term: 'x'.repeat(161) }] }).success).toBe(false);
    expect(FactGridEntry.props.safeParse({ ...base, facts: [{ ...fact, value: 'x'.repeat(513) }] }).success).toBe(false);
    expect(FactGridEntry.props.safeParse({ ...base, facts: [{ ...fact, note: 'x'.repeat(241) }] }).success).toBe(false);
  });

  it('declares no personalization axis', () => {
    expect(FactGridEntry.personalization).toBeNull();
  });
});
