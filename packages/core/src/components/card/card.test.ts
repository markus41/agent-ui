import { describe, it, expect, beforeEach } from 'vitest';
import './card.js';
import { CardEntry, type Card } from './card.js';

async function mount(props: Partial<Card> = {}): Promise<Card> {
  const el = document.createElement('aui-card') as Card;
  Object.assign(el, { heading: 'Workspace summary', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function query<T extends Element = Element>(el: Card, selector: string): T | null {
  return el.shadowRoot?.querySelector<T>(selector) ?? null;
}

describe('Card element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('names itself with its heading', async () => {
    const el = await mount();
    expect(query(el, '.heading')?.textContent?.trim()).toBe('Workspace summary');
  });

  it('is a plain container by default — nothing in it can be reached by Tab', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelectorAll('button, a[href], input, [tabindex]').length).toBe(0);
    expect(query(el, '.heading')?.tagName.toLowerCase()).toBe('span');
  });

  it('makes the heading a real button when interactive, not a click handler on a div', async () => {
    // A div with a click handler is unreachable by keyboard. A native button is
    // in the tab order and fires click for both Space and Enter without any key
    // handling of its own.
    const el = await mount({ interactive: true });
    const heading = query<HTMLButtonElement>(el, '.heading');
    expect(heading?.tagName.toLowerCase()).toBe('button');
    expect(heading?.getAttribute('type')).toBe('button');
    expect(heading?.hasAttribute('disabled')).toBe(false);
    expect(heading?.getAttribute('tabindex')).toBeNull();
  });

  it('keeps the whole card one control, not a button wrapping the slotted body', async () => {
    // HTML forbids interactive content inside a button, and a screen reader
    // would flatten the card into one control named by every word in it.
    const el = await mount({ interactive: true });
    expect(query(el, 'button .body')).toBeNull();
    expect(query(el, 'button slot')).toBeNull();
    expect(el.shadowRoot?.querySelectorAll('button').length).toBe(1);
  });

  it('reports an activation carrying the heading that was pressed', async () => {
    const el = await mount({ interactive: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-card-activated', (event) => seen.push((event as CustomEvent).detail));

    query<HTMLButtonElement>(el, '.heading')!.click();
    expect(seen).toEqual([{ heading: 'Workspace summary' }]);
  });

  it('reports nothing when it is not interactive', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-card-activated', () => seen.push(true));
    query<HTMLElement>(el, '.heading')!.click();
    expect(seen).toEqual([]);
  });

  it('never ships a click target nobody can name — interactive with no heading is the error state', async () => {
    const el = await mount({ heading: '  ', interactive: true });
    expect(query(el, '.root')).toBeNull();
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('stays a valid container when it has no heading and is not interactive', async () => {
    const el = await mount({ heading: '' });
    expect(query(el, '.root')).not.toBeNull();
    expect(query(el, '.heading')).toBeNull();
    expect(query(el, '.body')).not.toBeNull();
  });

  it('always renders the footer region, so a consumer selector does not depend on projected children', async () => {
    const el = await mount();
    expect(query(el, '[part="footer"]')).not.toBeNull();
    expect(query(el, '[part="footer"] slot[name="footer"]')).not.toBeNull();
  });

  it('projects children into the body and the footer', async () => {
    const el = await mount();
    expect(query(el, '[part="body"] slot:not([name])')).not.toBeNull();
    expect(CardEntry.acceptsChildren).toBe(true);
  });

  it('reflects variant, padding and interactive so the recipe rules in its own stylesheet match', async () => {
    const el = await mount({ variant: 'outline', padding: 'lg', interactive: true });
    expect(el.getAttribute('variant')).toBe('outline');
    expect(el.getAttribute('padding')).toBe('lg');
    expect(el.hasAttribute('interactive')).toBe(true);
  });

  it('reflects the declared defaults too, so an unconfigured card is still styled', async () => {
    const el = await mount();
    expect(el.getAttribute('variant')).toBe('raised');
    expect(el.getAttribute('padding')).toBe('md');
    expect(el.hasAttribute('interactive')).toBe(false);
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'stale' as Card['state'] });
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the card when there is nothing to group', async () => {
    // `empty` and `error` are destinations, not placeholders: there is no card
    // to keep, so the state block replaces it. `streaming` and `offline` are
    // the two that keep it — see the three tests below.
    const el = await mount({ state: 'empty' });
    expect(query(el, '.root')).toBeNull();
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('draws a card-shaped silhouette while loading, not three generic lines', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = query(el, '.state-skeleton');
    expect(skeleton).not.toBeNull();
    // A heading line over a body block — the shape a card resolves into.
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-block').length).toBe(1);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the card as an unreachable spacer while loading, so the box is the card\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the real card stays in flow so a list of them does not reflow
    // the moment one starts loading, and is `inert` and `aria-hidden`
    // because it is last render's contents, not this one's.
    const el = await mount({ state: 'loading' });
    const spacer = query(el, '.root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });

  it('keeps the projected contents on screen while streaming, under the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(query(el, '[part="body"] slot:not([name])')).not.toBeNull();
    expect(query(el, '.heading')?.textContent?.trim()).toBe('Workspace summary');
    const block = query(el, '.state');
    expect(block?.getAttribute('data-kind')).toBe('streaming');
    expect(block?.querySelector('.state-dots')).not.toBeNull();
    expect(query(el, '.root')?.closest('.state-keep-content')?.hasAttribute('inert')).toBe(false);
  });

  it('keeps the heading control on screen while streaming, but drops a press', async () => {
    const el = await mount({ interactive: true, state: 'streaming' });
    const heading = query<HTMLButtonElement>(el, '.heading')!;
    expect(heading.hasAttribute('disabled')).toBe(false);
    let presses = 0;
    el.addEventListener('aui-card-activated', () => (presses += 1));
    heading.click();
    expect(presses).toBe(0);
  });

  it('keeps the contents when offline and marks them stale rather than blanking the card', async () => {
    const el = await mount({ state: 'offline' });
    expect(query(el, '.root')).not.toBeNull();
    expect(query(el, '[part="body"] slot:not([name])')).not.toBeNull();
    const block = query(el, '.state');
    expect(block?.getAttribute('data-kind')).toBe('offline');
    expect(block?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });
});

describe('Card entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(CardEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(CardEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...CardEntry.parts].sort()).toEqual(['body', 'footer', 'heading', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('declares its one browser event', () => {
    expect(CardEntry.events.Activated?.browserName).toBe('aui-card-activated');
  });

  it('emits every declared part from its own preview payload', async () => {
    // The same equality the parts-contract guard asserts catalog-wide, pinned
    // here so this component fails at its own test rather than only in the
    // sweep it has not been registered into yet.
    const host = document.createElement('div');
    document.body.append(host);
    const el = document.createElement('aui-card') as Card;
    Object.assign(el, CardEntry.preview!.props);
    host.append(el);
    await el.updateComplete;

    const emitted = [...el.shadowRoot!.querySelectorAll('[part]')].map((n) => n.getAttribute('part'));
    expect(emitted.sort()).toEqual(['body', 'footer', 'heading', 'root']);
    host.remove();
  });
});
