// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import axe from 'axe-core';
import './center.js';
import { CenterEntry, CENTER_MIN_HEIGHTS, type Center } from './center.js';

const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function mount(props: Partial<Center> = {}, childCount = 1): Promise<Center> {
  const el = document.createElement('aui-center') as Center;
  Object.assign(el, props);
  for (let index = 0; index < childCount; index++) {
    const child = document.createElement('span');
    child.textContent = `item ${index + 1}`;
    el.append(child);
  }
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function sheet(el: Center): string {
  return [...(el.shadowRoot?.querySelectorAll('style') ?? [])].map((node) => node.textContent).join('\n');
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('Center layout', () => {
  it('centers projected content on both axes', async () => {
    const css = sheet(await mount());
    expect(css).toMatch(/\.root\s*\{[^}]*display:\s*flex/);
    expect(css).toMatch(/\.root\s*\{[^}]*align-items:\s*center/);
    expect(css).toMatch(/\.root\s*\{[^}]*justify-content:\s*center/);
  });

  it('promotes projected children into the flex layout', async () => {
    expect(sheet(await mount({}, 2))).toMatch(/slot\s*\{[^}]*display:\s*contents/);
  });

  it('uses an inline outer formatting context only when requested', async () => {
    const css = sheet(await mount({ inline: true }));
    expect(css).toMatch(/:host\(\[inline\]\)\s*\{[^}]*display:\s*inline-flex/);
    expect(css).toMatch(/:host\(\[inline\]\) \.root\s*\{[^}]*inline-size:\s*auto/);
  });

  it('maps semantic heights without accepting model-authored CSS lengths', async () => {
    const css = sheet(await mount());
    for (const value of CENTER_MIN_HEIGHTS) {
      expect(css).toContain(`[min-height='${value}']`);
    }
    const el = await mount({ minHeight: '100px' as Center['minHeight'] });
    expect(el.minHeight).toBe('none');
    expect(el.getAttribute('min-height')).toBe('none');
  });

  it('preserves semantic height and centered layout in designed states', async () => {
    const el = await mount({ minHeight: 'panel', state: 'loading' });
    const css = sheet(el);
    expect(el.shadowRoot?.querySelector('[part="state"]')).not.toBeNull();
    expect(css).toMatch(/\[min-height='panel'\]\) :is\(\.root, \.state\)[^{]*\{[^}]*min-block-size/);
    expect(css).toMatch(/\.state\s*\{[^}]*align-items:\s*center/);
    expect(css).toMatch(/\.state\s*\{[^}]*justify-content:\s*center/);
  });

  it('paints nothing and adds no accessibility role', async () => {
    const el = await mount();
    const root = /\.root\s*\{([^}]*)\}/.exec(sheet(el))?.[1] ?? '';
    for (const property of ['background', 'border:', 'padding']) expect(root).not.toContain(property);
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('role')).toBeNull();
  });

  it('is axe-clean with projected content', async () => {
    const results = await axe.run(await mount({}, 2), {
      rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
    });
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
});

describe('Center catalog contract', () => {
  it('declares all states, described props, children and stable parts', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready']) {
      expect(CenterEntry.states[state as 'loading']).toBeDefined();
    }
    for (const schema of Object.values(CenterEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(CenterEntry.acceptsChildren).toBe(true);
    expect(CenterEntry.parts).toEqual(['root', 'state', 'state-glyph', 'state-action']);
    expect(CenterEntry.personalization).toBeNull();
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
