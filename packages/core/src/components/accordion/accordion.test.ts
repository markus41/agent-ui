import { describe, it, expect, beforeEach } from 'vitest';
import axe from 'axe-core';
import './accordion.js';
import { AccordionEntry, type Accordion, type AccordionItem } from './accordion.js';

const ITEMS: AccordionItem[] = [
  { id: 'reach', heading: 'What this workspace can see', detail: 'The sources you connected.' },
  { id: 'storage', heading: 'Where your documents live', detail: 'In your own tenant.' },
  { id: 'review', heading: 'How access is reviewed' },
];

async function mount(props: Partial<Accordion> = {}): Promise<Accordion> {
  const el = document.createElement('aui-accordion') as Accordion;
  Object.assign(el, { items: ITEMS, open: ['storage'], ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function triggers(el: Accordion): HTMLButtonElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.trigger') ?? [])];
}

function panels(el: Accordion): HTMLElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLElement>('.panel') ?? [])];
}

function expanded(el: Accordion): (string | null)[] {
  return triggers(el).map((trigger) => trigger.getAttribute('aria-expanded'));
}

function emittedParts(el: Accordion): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

describe('Accordion element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders one section per item, each headed by a real button', async () => {
    const el = await mount();
    expect(triggers(el)).toHaveLength(3);
    for (const trigger of triggers(el)) {
      expect(trigger.tagName).toBe('BUTTON');
      expect(trigger.getAttribute('type')).toBe('button');
      // Native buttons already fire click for both Space and Enter. A keydown
      // handler of our own is how those two keys drift apart.
      expect(trigger.closest('h3')).not.toBeNull();
    }
  });

  it('says which sections are open, on the trigger and not the panel', async () => {
    const el = await mount();
    expect(expanded(el)).toEqual(['false', 'true', 'false']);
    expect(panels(el).map((panel) => panel.hasAttribute('hidden'))).toEqual([true, false, true]);
  });

  it('wires aria-controls and aria-labelledby to elements in the same shadow root', async () => {
    const el = await mount();
    triggers(el).forEach((trigger, index) => {
      const panel = el.shadowRoot?.getElementById(trigger.getAttribute('aria-controls')!);
      expect(panel).toBe(panels(el)[index]);
      expect(el.shadowRoot?.getElementById(panel!.getAttribute('aria-labelledby')!)).toBe(trigger);
    });
  });

  it('opens one section at a time by default, shutting the one that was open', async () => {
    const el = await mount();
    triggers(el)[0]?.click();
    await el.updateComplete;
    expect(expanded(el)).toEqual(['true', 'false', 'false']);
  });

  it('keeps several open when multiple is set', async () => {
    const el = await mount({ multiple: true });
    triggers(el)[0]?.click();
    await el.updateComplete;
    expect(expanded(el)).toEqual(['true', 'true', 'false']);
  });

  it('shuts a section that is already open', async () => {
    const el = await mount();
    triggers(el)[1]?.click();
    await el.updateComplete;
    expect(expanded(el)).toEqual(['false', 'false', 'false']);
  });

  it('reports the id and whether that section is now open', async () => {
    const el = await mount();
    const seen: { id: string; open: boolean }[] = [];
    el.addEventListener('aui-accordion-toggled', (event) => {
      seen.push((event as CustomEvent<{ id: string; open: boolean }>).detail);
    });
    triggers(el)[0]?.click();
    await el.updateComplete;
    triggers(el)[0]?.click();
    await el.updateComplete;
    expect(seen).toEqual([
      { id: 'reach', open: true },
      { id: 'reach', open: false },
    ]);
  });

  it('ignores an open id that names no section', async () => {
    // The ordinary disagreement: a host swaps the set and leaves a stale id
    // behind. Kept, it would be a phantom nothing on screen could close.
    const el = await mount({ open: ['gone', 'review'] });
    expect(expanded(el)).toEqual(['false', 'false', 'true']);
  });

  it('rejects duplicate section ids before ambiguous controls reach the DOM', async () => {
    const el = await mount({
      items: [ITEMS[0]!, { ...ITEMS[1]!, id: ` ${ITEMS[0]!.id} ` }],
    });
    expect(triggers(el)).toHaveLength(0);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('renders an axe-clean error fallback for duplicate section ids', async () => {
    const el = await mount({ items: [ITEMS[0]!, ITEMS[0]!] });
    const result = await axe.run(el, {
      rules: { 'color-contrast': { enabled: false }, 'target-size': { enabled: false } },
    });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });

  it('takes the FIRST surviving id when several arrive and multiple is off', async () => {
    const el = await mount({ open: ['reach', 'review'] });
    expect(expanded(el)).toEqual(['true', 'false', 'false']);
  });

  it('renders a section with no detail without inventing prose for it', async () => {
    const el = await mount({ open: ['review'] });
    expect(panels(el)[2]?.querySelector('.detail')).toBeNull();
    expect(panels(el)[2]?.hasAttribute('hidden')).toBe(false);
  });

  it('leaves every header its own tab stop — an accordion is not a roving composite', async () => {
    const el = await mount();
    for (const trigger of triggers(el)) {
      expect(trigger.getAttribute('tabindex')).toBeNull();
    }
  });

  it('shows the empty state rather than a bare hairline', async () => {
    const el = await mount({ items: [] });
    expect(triggers(el)).toHaveLength(0);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'expanded' as Accordion['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('draws a column of closed headings while loading, and no words inside it', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(3);
    // The silhouette sits inside aria-hidden, so a word in it is a word no
    // reader will ever hear.
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the sections that have arrived while streaming, under the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(triggers(el).map((trigger) => trigger.textContent?.trim())).toEqual(
      ITEMS.map((item) => item.heading),
    );
    const block = el.shadowRoot?.querySelector('.state');
    expect(block?.getAttribute('data-kind')).toBe('streaming');
    expect(block?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps the sections when offline and marks them stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(triggers(el).length).toBe(ITEMS.length);
    expect(panels(el).length).toBe(ITEMS.length);
    const block = el.shadowRoot?.querySelector('.state');
    expect(block?.getAttribute('data-kind')).toBe('offline');
    expect(block?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });
});

describe('Accordion entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(AccordionEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(AccordionEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('projects nothing — the detail is data, not slotted markup', () => {
    expect(AccordionEntry.acceptsChildren).toBe(false);
  });

  it('emits exactly the parts it declares, and declares exactly what it emits', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      const el = await mount({ state });
      for (const part of emittedParts(el)) seen.add(part);
      el.remove();
    }
    expect([...seen].sort()).toEqual([...AccordionEntry.parts].sort());
  });
});
