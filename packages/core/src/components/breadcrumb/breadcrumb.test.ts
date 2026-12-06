// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom: this component renders a real anchor and
 * the assertions below turn on click defaults and on `adoptedStyleSheets`,
 * both of which happy-dom models differently — see the motion-contract guard's
 * header for the same choice.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import axe from 'axe-core';
import './breadcrumb.js';
import { BreadcrumbEntry, type Breadcrumb, type Crumb } from './breadcrumb.js';
import { setLocaleContext } from '../../localization.js';

/** See progress.test.ts for why these two rules are disabled by name. */
const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function axeViolations(el: Element): Promise<string[]> {
  const results = await axe.run(el, {
    rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

const TRAIL: Crumb[] = [
  { id: 'workspace', label: 'Workspace', href: '/workspace' },
  { id: 'documents', label: 'Documents', href: '/workspace/documents' },
  { id: 'contracts', label: 'Contracts' },
];

async function mount(props: Partial<Breadcrumb> = {}): Promise<Breadcrumb> {
  const el = document.createElement('aui-breadcrumb') as Breadcrumb;
  Object.assign(el, { items: TRAIL, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function crumbs(el: Breadcrumb): HTMLElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLElement>('.crumb, .current') ?? [])];
}

function click(node: Element, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  node.dispatchEvent(event);
  return event;
}

function observeComponentDefault(node: Element, type: 'click' | 'auxclick'): () => boolean {
  let componentPrevented = false;
  node.addEventListener(type, (event) => {
    componentPrevented = event.defaultPrevented;
    // Suppress jsdom's deferred navigation after recording what the component
    // did. The browser-default contract is the value observed before this.
    event.preventDefault();
  });
  return () => componentPrevented;
}

function emittedParts(el: Breadcrumb): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

describe('Breadcrumb element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is a named navigation landmark wrapping an ordered list', async () => {
    // Named, because a page can hold several nav landmarks and an unnamed one
    // is announced as "navigation" with nothing to tell it from the others.
    const el = await mount();
    const nav = el.shadowRoot?.querySelector('nav');
    expect(nav?.getAttribute('aria-label')).toBe('Breadcrumb');
    expect(nav?.firstElementChild?.tagName).toBe('OL');
  });

  it('localizes the navigation landmark label', async () => {
    const el = await mount();
    setLocaleContext(el, {
      messages: ({ id, defaultMessage }) => id === 'breadcrumb.label' ? 'Ruta de navegación' : defaultMessage,
    });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('nav')?.getAttribute('aria-label')).toBe('Ruta de navegación');
  });

  it('holds only <li> children, so the list parses as one', async () => {
    const el = await mount();
    const children = [...(el.shadowRoot?.querySelector('ol')?.children ?? [])];
    expect(children).toHaveLength(3);
    expect(children.every((child) => child.tagName === 'LI')).toBe(true);
  });

  it('marks the LAST crumb as the current page and draws it as plain text', async () => {
    const el = await mount();
    const current = el.shadowRoot?.querySelector('[aria-current="page"]');
    expect(current?.textContent?.trim()).toBe('Contracts');
    expect(current?.tagName).toBe('SPAN');
    // Exactly one: two crumbs claiming to be the current page is a trail that
    // does not know where it is.
    expect(el.shadowRoot?.querySelectorAll('[aria-current]')).toHaveLength(1);
  });

  it('leaves the current page out of the tab order — it goes nowhere', async () => {
    const el = await mount();
    const focusable = el.shadowRoot?.querySelectorAll('a[href], button, [tabindex]');
    expect(focusable).toHaveLength(2);
    for (const node of focusable ?? []) expect(node.getAttribute('aria-current')).toBeNull();
  });

  it('hides every separator from the reader, so no slash is spoken between crumbs', async () => {
    const el = await mount();
    const separators = [...(el.shadowRoot?.querySelectorAll('.separator') ?? [])];
    // One fewer than the crumbs: a trailing separator after the current page
    // draws a trail that continues into nothing.
    expect(separators).toHaveLength(TRAIL.length - 1);
    for (const separator of separators) expect(separator.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders a crumb with an address as a real link, and one without as a button', async () => {
    const el = await mount();
    const [first, second, current] = crumbs(el);
    expect(first?.tagName).toBe('A');
    expect(first?.getAttribute('href')).toBe('/workspace');
    expect(second?.tagName).toBe('A');
    expect(current?.tagName).toBe('SPAN');

    const noHref = await mount({ items: [{ id: 'root', label: 'Workspace' }, ...TRAIL.slice(1)] });
    expect(crumbs(noHref)[0]?.tagName).toBe('BUTTON');
  });

  it('reports the crumb that was activated, by id', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-breadcrumb-item-activated', (event) =>
      seen.push((event as CustomEvent).detail),
    );
    click(crumbs(el)[1]!);
    expect(seen).toEqual([{ id: 'documents' }]);
  });

  it('does not navigate — a plain activation is taken back and reported instead', async () => {
    // The host owns routing. An anchor that followed its own href would be a
    // second driver of a flow the host is already driving.
    const el = await mount();
    const event = click(crumbs(el)[0]!);
    expect(event.defaultPrevented).toBe(true);
  });

  it.each([
    ['ctrl', { ctrlKey: true }],
    ['meta', { metaKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
  ])('leaves %s activation browser-native', async (_label, init) => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-breadcrumb-item-activated', (event) =>
      seen.push((event as CustomEvent).detail),
    );
    const crumb = crumbs(el)[0]!;
    const componentPrevented = observeComponentDefault(crumb, 'click');
    click(crumb, init);
    expect(componentPrevented()).toBe(false);
    expect(seen).toEqual([]);
  });

  it('leaves a browser middle-click activation browser-native', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-breadcrumb-item-activated', (event) =>
      seen.push((event as CustomEvent).detail),
    );
    const crumb = crumbs(el)[0]!;
    const componentPrevented = observeComponentDefault(crumb, 'auxclick');
    const event = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    crumb.dispatchEvent(event);
    expect(componentPrevented()).toBe(false);
    expect(seen).toEqual([]);
  });

  it('ignores a browser right-click activation', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-breadcrumb-item-activated', (event) =>
      seen.push((event as CustomEvent).detail),
    );
    const crumb = crumbs(el)[0]!;
    const componentPrevented = observeComponentDefault(crumb, 'auxclick');
    const event = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 2 });
    crumb.dispatchEvent(event);
    expect(componentPrevented()).toBe(false);
    expect(seen).toEqual([]);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,bad',
    '//evil.example/path',
    'https://user:pass@example.com/',
    'http://[bad',
    '/bad%zz',
  ])('does not render an unsafe or malformed target: %s', async (href) => {
    const el = await mount({ items: [{ id: 'unsafe', label: 'Unsafe', href }, TRAIL[2]!] });
    expect(crumbs(el)[0]?.tagName).toBe('BUTTON');
  });

  it('offers no way to activate the place the person is already on', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-breadcrumb-item-activated', (event) =>
      seen.push((event as CustomEvent).detail),
    );
    click(el.shadowRoot!.querySelector('[aria-current="page"]')!);
    expect(seen).toEqual([]);
  });

  it('treats an empty trail as the empty state, not an empty landmark', async () => {
    // An announced <nav> holding nothing promises a landmark and then has
    // nothing inside it.
    const el = await mount({ items: [] });
    expect(el.shadowRoot?.querySelector('nav')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('treats a trail whose crumbs are all wordless as the error state', async () => {
    // Something WAS sent, so this is not the same fact as an empty trail.
    const el = await mount({ items: [{ id: 'a', label: '' }, { id: 'b', label: '   ' }] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('drops a wordless crumb rather than shipping a link nobody can name', async () => {
    const el = await mount({
      items: [{ id: 'workspace', label: 'Workspace' }, { id: 'ghost', label: '  ' }, { id: 'here', label: 'Contracts' }],
    });
    expect(crumbs(el).map((node) => node.textContent?.trim())).toEqual(['Workspace', 'Contracts']);
  });

  it('keeps "the last crumb is where you are" true after a wordless one is dropped', async () => {
    const el = await mount({
      items: [{ id: 'workspace', label: 'Workspace' }, { id: 'here', label: 'Contracts' }, { id: 'ghost', label: '' }],
    });
    expect(el.shadowRoot?.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe(
      'Contracts',
    );
  });

  it('draws no separator at all for a single-crumb trail', async () => {
    const el = await mount({ items: [{ id: 'workspace', label: 'Workspace' }] });
    expect(el.shadowRoot?.querySelectorAll('.separator')).toHaveLength(0);
    expect(el.shadowRoot?.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe(
      'Workspace',
    );
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'navigating' as Breadcrumb['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(el.shadowRoot?.querySelector('nav')).toBeNull();
  });

  it('draws a row of crumb-shaped bars while loading, shaped like the trail itself', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.sk-row')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('.sk-line')).toHaveLength(3);
  });

  it('keeps the trail on screen under offline, with the stale marker beside it', async () => {
    const el = await mount({ state: 'offline' });
    expect(crumbs(el).map((node) => node.textContent?.trim())).toEqual([
      'Workspace',
      'Documents',
      'Contracts',
    ]);
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('keeps the trail on screen under streaming, with the live indicator beside it', async () => {
    const el = await mount({ state: 'streaming' });
    expect(crumbs(el).map((node) => node.textContent?.trim())).toEqual([
      'Workspace',
      'Documents',
      'Contracts',
    ]);
    expect(el.shadowRoot?.querySelectorAll('.state-dots i')).toHaveLength(3);
  });
});

describe('Breadcrumb accessibility', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is axe-clean in every designed state, and with either crumb shape', async () => {
    const failures: string[] = [];
    let checked = 0;
    const shapes: Record<string, Crumb[]> = {
      linked: TRAIL,
      unlinked: TRAIL.map(({ id, label }) => ({ id, label })),
      single: [{ id: 'workspace', label: 'Workspace' }],
    };
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const [shape, items] of Object.entries(shapes)) {
        const el = await mount({ state, items });
        for (const violation of await axeViolations(el)) failures.push(`[${state}/${shape}] ${violation}`);
        el.remove();
        checked += 1;
      }
    }
    expect(checked).toBe(18);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('gives every crumb a keyboard user can reach an accessible name', async () => {
    // The single check the central keyboard guard makes, asserted here so a
    // nameless link cannot reach registration.
    const el = await mount();
    const focusable = [...(el.shadowRoot?.querySelectorAll<HTMLElement>('a[href], button') ?? [])];
    expect(focusable.length).toBeGreaterThan(0);
    for (const node of focusable) {
      const name = node.getAttribute('aria-label') ?? node.textContent?.trim() ?? '';
      expect(name, `<${node.tagName.toLowerCase()}> has no accessible name`).not.toBe('');
    }
  });
});

describe('Breadcrumb entry', () => {
  it.each([
    '/workspace',
    '../workspace',
    '?view=all',
    '#section',
    'https://example.com/path',
    'http://example.com/',
  ])('accepts a safe navigation target: %s', (href) => {
    expect(
      BreadcrumbEntry.props.safeParse({
        items: [{ id: 'safe', label: 'Safe', href }],
        state: 'ready',
      }).success,
    ).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,bad',
    '//evil.example/path',
    '//breadcrumb.invalid/path',
    'https://user:pass@example.com/',
    'http://[bad',
    '/bad%zz',
  ])('rejects an unsafe or malformed catalog target: %s', (href) => {
    expect(
      BreadcrumbEntry.props.safeParse({
        items: [{ id: 'unsafe', label: 'Unsafe', href }],
        state: 'ready',
      }).success,
    ).toBe(false);
  });
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(BreadcrumbEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(BreadcrumbEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('requires the trail, so a breadcrumb with nothing in it cannot be generated silently', () => {
    expect(BreadcrumbEntry.props.shape['items']?.isOptional()).toBe(false);
  });

  it('projects nothing — the host owns what is below, not this element', () => {
    expect(BreadcrumbEntry.acceptsChildren).toBe(false);
  });

  it('declares the one browser event it emits', () => {
    const event = BreadcrumbEntry.events['ItemActivated'];
    expect(event?.browserName).toBe('aui-breadcrumb-item-activated');
    expect(event?.detail.shape['id']?.description).toBeTruthy();
  });

  it('emits exactly the parts it declares, and declares exactly what it emits', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      const el = await mount({ state });
      for (const part of emittedParts(el)) seen.add(part);
      el.remove();
    }
    expect([...seen].sort()).toEqual([...BreadcrumbEntry.parts].sort());
  });
});
