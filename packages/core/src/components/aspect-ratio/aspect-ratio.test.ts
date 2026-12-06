// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import axe from 'axe-core';
import './aspect-ratio.js';
import {
  AspectRatioEntry,
  ASPECT_RATIOS,
  ASPECT_RATIO_FITS,
  type AspectRatio,
} from './aspect-ratio.js';

const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function mount(props: Partial<AspectRatio> = {}): Promise<AspectRatio> {
  const el = document.createElement('aui-aspect-ratio') as AspectRatio;
  Object.assign(el, props);
  const child = document.createElement('img');
  child.alt = 'A generated dashboard preview';
  child.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  el.append(child);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function sheet(el: AspectRatio): string {
  return [...(el.shadowRoot?.querySelectorAll('style') ?? [])].map((s) => s.textContent).join('\n');
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('AspectRatio geometry', () => {
  it('maps every named ratio to a fixed CSS proportion', async () => {
    const css = sheet(await mount());
    const expected = {
      square: '1 / 1',
      portrait: '3 / 4',
      landscape: '4 / 3',
      wide: '16 / 9',
      cinema: '21 / 9',
    } as const;
    for (const ratio of ASPECT_RATIOS) {
      expect(css).toMatch(new RegExp(`\\[ratio='${ratio}'\\][^}]*aspect-ratio:\\s*${expected[ratio].replace('/', '\\/')}`));
    }
  });

  it('fills and clips a stable frame without reaching into child semantics', async () => {
    const css = sheet(await mount());
    expect(css).toMatch(/:host\s*\{[^}]*overflow:\s*hidden/);
    expect(css).toMatch(/\.root\s*\{[^}]*block-size:\s*100%/);
    expect(css).toMatch(/::slotted\(\*\)\s*\{[^}]*inline-size:\s*100%/);
  });

  it('maps each fit option to object-fit', async () => {
    const css = sheet(await mount());
    for (const fit of ASPECT_RATIO_FITS) {
      expect(css).toMatch(new RegExp(`\\[fit='${fit}'\\][^}]*object-fit:\\s*${fit}`));
    }
  });

  it.each([
    ['ratio', 'golden', 'wide'],
    ['fit', 'crop', 'cover'],
  ])('normalises unsupported %s values', async (prop, bad, expected) => {
    const el = await mount({ [prop]: bad } as Partial<AspectRatio>);
    expect(el[prop as 'ratio']).toBe(expected);
    expect(el.getAttribute(prop)).toBe(expected);
  });
});

describe('AspectRatio semantics and catalog', () => {
  it('becomes a named region only when a non-blank label is supplied', async () => {
    const unnamed = await mount({ label: '   ' });
    const unnamedRoot = unnamed.shadowRoot?.querySelector('.root');
    expect(unnamedRoot?.getAttribute('role')).toBeNull();
    expect(unnamedRoot?.getAttribute('aria-label')).toBeNull();

    const named = await mount({ label: 'Generated artifact preview' });
    const namedRoot = named.shadowRoot?.querySelector('.root');
    expect(namedRoot?.getAttribute('role')).toBe('region');
    expect(namedRoot?.getAttribute('aria-label')).toBe('Generated artifact preview');
  });

  it('projects content and is axe-clean', async () => {
    const el = await mount({ label: 'Generated artifact preview' });
    expect(el.shadowRoot?.querySelector('slot')).not.toBeNull();
    const results = await axe.run(el, {
      rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });

  it('declares the complete host-safe manifest contract', () => {
    expect(AspectRatioEntry.acceptsChildren).toBe(true);
    expect(AspectRatioEntry.personalization).toBeNull();
    expect(AspectRatioEntry.parts).toEqual(['root', 'state', 'state-glyph', 'state-action']);
    expect(AspectRatioEntry.events).toEqual({});
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready']) {
      expect(AspectRatioEntry.states[state as 'ready']).toBeDefined();
    }
    for (const [, schema] of Object.entries(AspectRatioEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('shows a block silhouette filling the frame while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-block')).not.toBeNull();
  });

  it('keeps its framed content on screen while streaming, with the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps its framed content on screen while offline, marked stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state[data-kind="offline"]')).not.toBeNull();
  });
});
