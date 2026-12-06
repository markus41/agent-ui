// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom, for the reason separator.test.ts gives:
 * happy-dom supports adoptedStyleSheets, so Lit never emits a <style> into the
 * shadow root and every stylesheet assertion below would read an empty string
 * and pass while checking nothing.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import axe from 'axe-core';
import './container.js';
import { ContainerEntry, type Container } from './container.js';

/** See progress.test.ts for why these two rules are disabled by name. */
const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function mount(props: Partial<Container> = {}): Promise<Container> {
  const el = document.createElement('aui-container') as Container;
  Object.assign(el, props);
  for (let i = 0; i < 3; i++) {
    const kid = document.createElement('span');
    kid.textContent = `item ${i + 1}`;
    el.append(kid);
  }
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function sheet(el: Container): string {
  return [...(el.shadowRoot?.querySelectorAll('style') ?? [])].map((s) => s.textContent).join('\n');
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('Container', () => {
  it('gives the slot display:contents, or the layout silently disappears', async () => {
    // Load-bearing. Slotted nodes take their layout box from where the <slot>
    // sits, so without this the slot is the single item and every child
    // collapses inside it -- the component still renders and lays out nothing.
    // Asserted against stylesheet text because jsdom does no layout.
    expect(sheet(await mount())).toMatch(/slot\s*\{[^}]*display:\s*contents/);
  });

  it('bounds itself and projected content inside narrow hosts', async () => {
    const css = sheet(await mount());
    expect(css).toMatch(/:host\s*\{[^}]*min-inline-size:\s*0/);
    expect(css).toMatch(/\.root\s*\{[^}]*min-inline-size:\s*0/);
    expect(css).toMatch(/\.root ::slotted\(\*\)\s*\{[^}]*max-inline-size:\s*100%/);
  });

  it.each([
    ['width', '1200px', 'lg'],
    ['gutter', 'xl', 'md']
  ])('rewrites an unrecognised %s (%s) to the documented default', async (prop, bad, want) => {
    // Each is a value a consumer plausibly reaches for, and each matches no
    // attribute selector -- so the browser default applies and the mistake
    // reads as a deliberate design in every screenshot.
    const el = await mount({ [prop]: bad } as Partial<Container>);
    expect(el[prop as keyof Container]).toBe(want);
    expect(el.getAttribute(prop)).toBe(want);
  });

  it('paints nothing of its own', async () => {
    const root = /\.root\s*\{([^}]*)\}/.exec(sheet(await mount()))?.[1] ?? '';
    const painting = ['background', 'border:'];
    for (const decl of painting) {
      const has = root.includes(decl);
      expect(has, `.root must not set ${decl}`).toBe(false);
    }
  });

  it('adds no ARIA role — the meaning belongs to what is slotted in', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('role')).toBeNull();
  });

  it('is axe-clean holding real children', async () => {
    const results = await axe.run(await mount(), {
      rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it('declares every state', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready']) {
      expect(ContainerEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ContainerEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('accepts children — a layout primitive that did not would be inert', () => {
    expect(ContainerEntry.acceptsChildren).toBe(true);
  });

  it('shows a block silhouette while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-block')).not.toBeNull();
  });

  it('keeps its content on screen while streaming, with the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps its content on screen while offline, marked stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state[data-kind="offline"]')).not.toBeNull();
  });
});
