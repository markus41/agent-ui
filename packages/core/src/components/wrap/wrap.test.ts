// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import axe from 'axe-core';
import './wrap.js';
import {
  WrapEntry,
  WRAP_ALIGNMENTS,
  WRAP_GAPS,
  WRAP_JUSTIFICATIONS,
  type Wrap,
} from './wrap.js';

async function mount(props: Partial<Wrap> = {}): Promise<Wrap> {
  const el = document.createElement('aui-wrap') as Wrap;
  Object.assign(el, props);
  for (const text of ['Alpha', 'Beta', 'Gamma']) {
    const chip = document.createElement('button');
    chip.textContent = text;
    el.append(chip);
  }
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function sheet(el: Wrap): string {
  return [...(el.shadowRoot?.querySelectorAll('style') ?? [])]
    .map((style) => style.textContent)
    .join('\n');
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('Wrap layout', () => {
  it('always wraps a row and promotes slotted children into the flex container', async () => {
    const css = sheet(await mount());
    expect(css).toMatch(/flex-flow:\s*row wrap/);
    expect(css).toMatch(/slot\s*\{[^}]*display:\s*contents/);
  });

  it('bounds itself and its items inside narrow embedded hosts', async () => {
    const css = sheet(await mount());
    expect(css).toMatch(/:host\s*\{[^}]*min-inline-size:\s*0/);
    expect(css).toMatch(/\.root\s*\{[^}]*min-inline-size:\s*0/);
    expect(css).toMatch(/\.root ::slotted\(\*\)\s*\{[^}]*max-inline-size:\s*100%/);
    expect(css).toMatch(/\.root ::slotted\(\*\)\s*\{[^}]*box-sizing:\s*border-box/);
  });

  it('maps every constrained gap to the token scale', async () => {
    const css = sheet(await mount());
    for (const gap of WRAP_GAPS) {
      const value = gap === 'none' ? '0' : `var\\(--aui-space-${gap},`;
      expect(css).toMatch(new RegExp(`\\[gap='${gap}'\\]\\) \\.root \\{ gap: ${value}`));
    }
  });

  it('normalises unsupported values to documented defaults', async () => {
    const el = await mount(
      { gap: 'huge', align: 'middle', justify: 'spread' } as unknown as Partial<Wrap>,
    );
    expect(el.gap).toBe('2');
    expect(el.align).toBe('center');
    expect(el.justify).toBe('start');
  });

  it('preserves all supported values', async () => {
    for (const gap of WRAP_GAPS) expect((await mount({ gap })).gap).toBe(gap);
    for (const align of WRAP_ALIGNMENTS) expect((await mount({ align })).align).toBe(align);
    for (const justify of WRAP_JUSTIFICATIONS) expect((await mount({ justify })).justify).toBe(justify);
  });
});

describe('Wrap contract', () => {
  it('is semantic-neutral and accessible with real interactive children', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('role')).toBeNull();
    const results = await axe.run(el, {
      rules: { 'color-contrast': { enabled: false }, 'target-size': { enabled: false } },
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });

  it('publishes a complete declarative surface', () => {
    expect(WrapEntry.acceptsChildren).toBe(true);
    expect(WrapEntry.parts).toEqual(['root', 'state', 'state-glyph', 'state-action']);
    expect(WrapEntry.personalization).toBeNull();
    for (const schema of Object.values(WrapEntry.props.shape)) expect(schema.description).toBeTruthy();
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready']) {
      expect(WrapEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('shows a block silhouette while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-block')).not.toBeNull();
  });

  it('keeps its items on screen while streaming, with the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps its items on screen while offline, marked stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state[data-kind="offline"]')).not.toBeNull();
  });
});
