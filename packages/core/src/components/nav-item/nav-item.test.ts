// @vitest-environment jsdom
// SVG validation needs an XML DOMParser; happy-dom 15 returns no document root.
import { describe, it, expect, beforeEach } from 'vitest';
import { render, type CSSResult } from 'lit';
import './nav-item.js';
import { NavItemEntry, NavItem } from './nav-item.js';

const PROJECT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18v14H3z"/><circle cx="12" cy="12" r="2"/></svg>';

async function mount(props: Partial<NavItem> = {}): Promise<NavItem> {
  const el = document.createElement('aui-nav-item') as NavItem;
  Object.assign(el, { label: 'Inbox', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function part(el: NavItem, name: string): Element | null {
  return el.shadowRoot?.querySelector(`[part="${name}"]`) ?? null;
}

function text(el: NavItem, name: string): string {
  return part(el, name)?.textContent?.trim() ?? '';
}

/**
 * The component's own stylesheet, as authored, with the prose taken out.
 *
 * Comments are documentation, not declarations. Scanning them as code is how a
 * comment that EXPLAINS why a property is absent gets read as the property
 * being present — the same mistake tools/guards/token-coverage.ts records, and
 * fixed the same way: strip, then match.
 */
const SHEET = (NavItem.styles as CSSResult[]).at(-1)!.cssText.replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * The declaration body of one rule, by its exact selector list.
 *
 * Exact, not "contains": these recipes differ by one attribute in the
 * selector, and a loose match would happily read the rail's rule for the
 * panel's. Returns `null` when nothing matches, so a rule that is renamed or
 * deleted fails the assertion that reads it instead of quietly comparing two
 * empty bodies to each other.
 */
function ruleBody(selector: string): string | null {
  const wanted = selector.replace(/\s+/g, ' ').trim();
  for (const match of SHEET.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (match[1]!.replace(/\s+/g, ' ').trim() === wanted) return match[2]!;
  }
  return null;
}

describe('NavItem element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows the label', async () => {
    const el = await mount();
    expect(text(el, 'label')).toBe('Inbox');
  });

  it('is one control whose accessible name is the label', async () => {
    const el = await mount();
    const root = part(el, 'root')!;
    expect(root.tagName.toLowerCase()).toBe('button');
    expect(root.textContent?.trim()).toContain('Inbox');
  });

  it('leaves the icon decorative — the label already says where the row goes', async () => {
    const el = await mount({ icon: '✉' });
    expect(text(el, 'icon')).toBe('✉');
    expect(part(el, 'icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders no icon element when there is no icon', async () => {
    const el = await mount();
    expect(part(el, 'icon')).toBeNull();
  });

  it('projects bounded SVG geometry as decoration while the label names the control', async () => {
    const el = await mount({ label: 'Projects', icon: 'P', iconSvg: PROJECT_ICON, count: 4 });
    const svg = part(el, 'icon')?.querySelector('svg');
    expect(svg?.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg?.querySelectorAll('path, circle')).toHaveLength(2);
    expect(svg?.getAttribute('stroke-width')).toBe('2.75');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
    expect(part(el, 'root')?.getAttribute('aria-label')).toBe('Projects');
    expect(part(el, 'root')?.getAttribute('aria-describedby')).toBe(part(el, 'count')?.id);

    el.iconSvg = '';
    await el.updateComplete;
    expect(part(el, 'icon')?.querySelector('svg')).toBeNull();
    expect(text(el, 'icon')).toBe('P');
  });

  it.each([
    '<script>window.executed=true</script>',
    '<foreignObject><button>Open</button></foreignObject>',
    '<a href="https://example.invalid"><path d="M0 0"/></a>',
    '<use href="https://example.invalid/icon.svg#icon"/>',
    '<path d="M0 0" onclick="window.executed=true"/>',
    '<path d="M0 0" style="fill:url(https://example.invalid)"/>',
    '<path d="M0 0" fill="url(https://example.invalid)"/>',
    '<path d="M0 0" tabindex="0"/>',
    '<svg viewBox="0 0 24 24"><path d="M0 0"/></svg>',
    '<path xmlns="https://example.invalid" d="M0 0"/>',
    '<title>A different accessible name</title>',
    '<!-- hidden payload -->',
    '<path d="M0 0"/>'.repeat(64),
  ])('rejects unsupported or interactive SVG content without losing the glyph fallback', async (content) => {
    const el = await mount({ icon: 'P', iconSvg: `<svg viewBox="0 0 24 24">${content}</svg>` });
    expect(part(el, 'icon')?.querySelector('svg')).toBeNull();
    expect(text(el, 'icon')).toBe('P');
  });

  it.each([
    '<!DOCTYPE svg><svg viewBox="0 0 24 24"/>',
    '<svg viewBox="0 0 0 24"/>',
    '<svg viewBox="0 0 24 24" onload="window.executed=true"/>',
    '<svg viewBox="0 0 24 24" focusable="true"/>',
    '<svg viewBox="0 0 24 24" aria-hidden="false"/>',
    '<svg viewBox="0 0 24 24"><path d="M0 0"></svg>',
    'x'.repeat(8193),
    null,
  ])('rejects malformed, oversized or nondecorative roots', async (iconSvg) => {
    const el = await mount({ icon: 'P', iconSvg: iconSvg as string });
    expect(text(el, 'icon')).toBe('P');
    expect(part(el, 'icon')?.querySelector('svg')).toBeNull();
  });

  it('keeps controlled SVG out of the declarative props and renderer', async () => {
    const props = { label: 'Projects', icon: 'P', iconSvg: PROJECT_ICON, state: 'ready' as const };
    expect(NavItemEntry.props.parse(props)).not.toHaveProperty('iconSvg');
    expect(NavItemEntry.elementProperties.find((property) => property.name === 'iconSvg')?.description).toContain('Controlled-only');
    const host = document.createElement('div');
    document.body.append(host);
    render(NavItemEntry.render({ props, children: () => '', dispatch: () => undefined }), host);
    const el = host.querySelector<NavItem>('aui-nav-item')!;
    await el.updateComplete;
    expect(el.iconSvg).toBe('');
    expect(text(el, 'icon')).toBe('P');
  });

  it('renders the count when there is one', async () => {
    const el = await mount({ count: 12 });
    expect(text(el, 'count')).toBe('12');
  });

  it('renders a zero count, because zero is an answer', async () => {
    // Hiding it would be a silent rule a caller cannot see: they passed a
    // number and got nothing. Omitting `count` is how you say "no count".
    const el = await mount({ count: 0 });
    expect(text(el, 'count')).toBe('0');
  });

  it('renders no count element when there is no count', async () => {
    const el = await mount();
    expect(part(el, 'count')).toBeNull();
  });

  it.each([[-1], [Number.NaN], [Number.POSITIVE_INFINITY]])(
    'draws nothing for a count of %p, which is not a number of things',
    async (count) => {
      const el = await mount({ count });
      expect(part(el, 'count')).toBeNull();
    },
  );

  it('shows a decorative chevron only when asked', async () => {
    const off = await mount();
    expect(part(off, 'chevron')).toBeNull();

    const on = await mount({ chevron: true });
    expect(part(on, 'chevron')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('carries active to a screen reader, not only to the eye', async () => {
    // The active treatment is a colour difference and nothing else, so without
    // aria-current the selected row would be selected only for people who can
    // see it — WCAG 1.4.1 in the one place a sidebar reliably breaks it.
    const el = await mount({ active: true });
    expect(part(el, 'root')?.getAttribute('aria-current')).toBe('page');
  });

  it('says nothing about currency when the row is not active', async () => {
    const el = await mount();
    expect(part(el, 'root')?.hasAttribute('aria-current')).toBe(false);
  });

  it('reports that the row was chosen, and names which row', async () => {
    const el = await mount({ label: 'Reports' });
    const seen: unknown[] = [];
    el.addEventListener('aui-nav-item-activated', (event) => {
      seen.push((event as CustomEvent).detail);
    });
    (part(el, 'root') as HTMLButtonElement).click();
    expect(seen).toEqual([{ label: 'Reports' }]);
  });

  it('lets the event cross the shadow boundary a host listens at', async () => {
    const el = await mount();
    const host = el.parentElement!;
    let crossed = false;
    host.addEventListener('aui-nav-item-activated', () => {
      crossed = true;
    });
    (part(el, 'root') as HTMLButtonElement).click();
    expect(crossed).toBe(true);
  });

  it('never renders an unnamed row — a nameless nav item is the error state', async () => {
    const el = await mount({ label: '   ', icon: '✉' });
    expect(part(el, 'root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('coerces an unrecognised state to error rather than rendering a blank row', async () => {
    const el = await mount({ state: 'selected' as NavItem['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the row for empty and error', async () => {
    for (const state of ['empty', 'error'] as const) {
      const el = await mount({ state });
      expect(part(el, 'root'), `${state} kept the row`).toBeNull();
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
    }
  });

  it('keeps the row under the notice while arriving, so the box is the row\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): an unreachable spacer while loading, readable while streaming.
    const loading = await mount({ state: 'loading' });
    const spacer = part(loading, 'root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved [part~="root"]')).not.toBeNull();
    expect(streaming.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    expect(streaming.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('streaming');
  });

  it('drops a press on the row while streaming — where it goes is not settled yet', async () => {
    const el = await mount({ state: 'streaming' });
    const row = part(el, 'root') as HTMLButtonElement;
    let presses = 0;
    el.addEventListener('aui-nav-item-activated', () => (presses += 1));
    row.click();
    expect(presses).toBe(0);
  });

  it('refuses to natively navigate an href row while streaming, not just to report the press', async () => {
    // The reserved-size contract puts the real, live anchor on screen under
    // `streaming` (unlike `loading`'s inert spacer) — so dropping the press
    // is not enough on its own; the browser's own click-follows-href
    // behavior has to be prevented too, or a click/auxclick would navigate
    // (and auxclick would open a new tab) with the host never told.
    const el = await mount({ state: 'streaming', href: '/reports' });
    const row = part(el, 'root') as HTMLAnchorElement;
    expect(row.tagName).toBe('A');
    let presses = 0;
    el.addEventListener('aui-nav-item-activated', () => (presses += 1));
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    row.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    const auxclick = new MouseEvent('auxclick', { bubbles: true, cancelable: true });
    row.dispatchEvent(auxclick);
    expect(auxclick.defaultPrevented).toBe(true);
    expect(presses).toBe(0);
  });

  it('marks the kept row busy while streaming, on both the button and the href row', async () => {
    const button = await mount({ state: 'streaming' });
    expect(part(button, 'root')?.getAttribute('aria-busy')).toBe('true');
    const anchor = await mount({ state: 'streaming', href: '/reports' });
    expect(part(anchor, 'root')?.getAttribute('aria-busy')).toBe('true');
    const ready = await mount({ state: 'ready' });
    expect(part(ready, 'root')?.hasAttribute('aria-busy')).toBe(false);
  });

  it('draws a single bar while loading, the shape of the one row it stands in for', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelectorAll('.sk-line')).toHaveLength(1);
  });

  it('reflects level, active and chevron so the recipe rules in its own stylesheet match', async () => {
    const el = await mount({ level: 'rail', active: true, chevron: true });
    expect(el.getAttribute('level')).toBe('rail');
    expect(el.hasAttribute('active')).toBe(true);
    expect(el.hasAttribute('chevron')).toBe(true);
  });

  it('reflects the declared default level too, so an unconfigured row is still styled', async () => {
    const el = await mount();
    expect(el.getAttribute('level')).toBe('panel');
  });
});

describe('NavItem active treatments', () => {
  const rail = ruleBody(":host([level='rail'][active]) .root");
  const panel = ruleBody(":host([level='panel'][active]) .root");

  it('gives each level its own active rule', () => {
    expect(rail).not.toBeNull();
    expect(panel).not.toBeNull();
  });

  it('draws the rail as a filled square — a fill, and no elevation', () => {
    expect(rail).toContain('background');
    expect(rail).toContain('--aui-surface-strong');
    // The other half of the pair. Without this the two treatments could
    // collapse into one card rule and every assertion above would still pass.
    expect(rail).not.toContain('box-shadow');
  });

  it('draws the panel as an elevated card — raised ground, hairline, shadow', () => {
    expect(panel).toContain('--aui-surface-raised');
    expect(panel).toContain('border-color');
    expect(panel).toContain('box-shadow');
    expect(panel).toContain('--aui-shadow-sm');
  });

  it('makes the two levels differ in DEPTH, not merely in wording', () => {
    expect(rail).not.toEqual(panel);
    expect(rail).not.toContain('--aui-surface-raised');
    expect(panel).not.toContain('--aui-surface-strong');
  });

  it.each([
    ['the flat ink rule', ':host([active]) .root'],
    ['the rail rule', ":host([level='rail'][active]) .root"],
    ['the panel rule', ":host([level='panel'][active]) .root"],
  ])('%s changes nothing that occupies space', (_label, selector) => {
    // The house law, asserted rather than described: state is encoded on the
    // row's ink and depth, never on its size. A padding or border-WIDTH here
    // would make a sidebar reflow every time the selection moved, which is the
    // twitch this component exists to remove. The border is already at full
    // width in transparent on the base rule, so the card needs no new box.
    const body = ruleBody(selector);
    expect(body).not.toBeNull();
    for (const property of [
      'padding',
      'margin',
      'border-width',
      'font-size',
      'font-weight',
      'inline-size',
      'block-size',
      'gap',
      'transform',
    ]) {
      expect(body, `${selector} declares ${property}`).not.toContain(property);
    }
  });

  it('says active in ink alone before either level adds anything', () => {
    const flat = ruleBody(':host([active]) .root');
    expect(flat).toContain('--aui-text');
    // No accent bar, no pill, no underline in the flat case.
    for (const property of ['border-inline-start', 'text-decoration', 'background', 'box-shadow']) {
      expect(flat, `the flat active rule declares ${property}`).not.toContain(property);
    }
  });
});

describe('NavItem navigation boundary', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it.each(['/inbox', './reports?mine=true#today', 'https://example.com/reports'])(
    'renders a safe target as a privacy-bounded anchor: %s',
    async (href) => {
      const el = await mount({ href });
      const root = part(el, 'root');
      expect(root?.tagName).toBe('A');
      expect(root?.getAttribute('href')).toBe(href);
      expect(root?.hasAttribute('target')).toBe(false);
      expect(root?.getAttribute('rel')).toBe('noopener noreferrer');
      expect(root?.getAttribute('referrerpolicy')).toBe('no-referrer');
    },
  );

  it.each([
    'javascript:alert(1)',
    'data:text/html,unsafe',
    '//evil.example/path',
    'https://user:secret@example.com/',
    ' /space',
    '/back\\slash',
    '/bad%zz',
    'http://[bad',
  ])('falls back to a button instead of exposing an unsafe target: %s', async (href) => {
    const el = await mount({ href });
    const root = part(el, 'root');
    expect(root?.tagName).toBe('BUTTON');
    expect(root?.hasAttribute('href')).toBe(false);
  });

  it.each([
    ['plain', {}],
    ['control-modified', { ctrlKey: true }],
    ['shift-modified', { shiftKey: true }],
  ])('keeps a %s activation host-controlled and reports it once', async (_label, init) => {
    const el = await mount({ href: '/reports' });
    const seen: unknown[] = [];
    el.addEventListener('aui-nav-item-activated', (event) => {
      seen.push((event as CustomEvent).detail);
    });
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
    part(el, 'root')?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(seen).toEqual([{ label: 'Inbox' }]);
  });

  it('keeps a middle-click host-controlled and reports it once', async () => {
    const el = await mount({ href: '/reports' });
    const seen: unknown[] = [];
    el.addEventListener('aui-nav-item-activated', (event) => {
      seen.push((event as CustomEvent).detail);
    });
    const event = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    part(el, 'root')?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(seen).toEqual([{ label: 'Inbox' }]);
  });

  it('keeps focus and the anchor identity when a safe target changes', async () => {
    const el = await mount({ href: '/inbox' });
    const root = part(el, 'root') as HTMLAnchorElement;
    root.focus();
    el.href = '/reports';
    await el.updateComplete;
    expect(part(el, 'root')).toBe(root);
    expect(el.shadowRoot?.activeElement).toBe(root);
    expect(root.getAttribute('href')).toBe('/reports');
  });

  it.each(['/inbox', 'https://example.com/reports'])('accepts a safe catalog target: %s', (href) => {
    expect(NavItemEntry.props.safeParse({ label: 'Inbox', href, state: 'ready' }).success).toBe(true);
  });

  it.each(['javascript:alert(1)', '//evil.example/path', 'https://user:secret@example.com/'])(
    'rejects an unsafe catalog target: %s',
    (href) => {
      expect(NavItemEntry.props.safeParse({ label: 'Inbox', href, state: 'ready' }).success).toBe(false);
    },
  );
});

describe('NavItem entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(NavItemEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(NavItemEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...NavItemEntry.parts].sort()).toEqual(['chevron', 'count', 'icon', 'label', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('reports a choice, and nothing that would authorise one', () => {
    expect(Object.keys(NavItemEntry.events)).toEqual(['Activated']);
    expect(NavItemEntry.events.Activated!.browserName).toBe('aui-nav-item-activated');
  });

  it('previews every optional part turned on, so no sweep is blind to one', async () => {
    // The same equality the parts-contract guard asserts catalog-wide, pinned
    // here so this component fails at its own test rather than only in the
    // sweep it has not been registered into yet. The catalog sweeps vary enum
    // props only, so a part gated on a BOOLEAN is reachable to them solely
    // through this payload.
    const host = document.createElement('div');
    document.body.append(host);
    const el = document.createElement('aui-nav-item') as NavItem;
    Object.assign(el, NavItemEntry.preview!.props);
    host.append(el);
    await el.updateComplete;

    const emitted = [...el.shadowRoot!.querySelectorAll('[part]')].map((n) =>
      n.getAttribute('part'),
    );
    expect(emitted.sort()).toEqual(['chevron', 'count', 'icon', 'label', 'root']);
    host.remove();
  });
});
