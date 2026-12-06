// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import axe from 'axe-core';
import './flex.js';
import {
  FlexEntry,
  FLEX_ALIGNMENTS,
  FLEX_DIRECTIONS,
  FLEX_GAPS,
  FLEX_JUSTIFICATIONS,
  FLEX_WRAPS,
  type Flex,
} from './flex.js';

const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function mount(props: Partial<Flex> = {}): Promise<Flex> {
  const el = document.createElement('aui-flex') as Flex;
  Object.assign(el, props);
  for (const text of ['Alpha', 'Beta', 'Gamma']) {
    const child = document.createElement('span');
    child.textContent = text;
    el.append(child);
  }
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function sheet(el: Flex): string {
  return [...(el.shadowRoot?.querySelectorAll('style') ?? [])]
    .map((style) => style.textContent)
    .join('\n');
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('Flex layout contract', () => {
  it('promotes assigned children into the flex formatting context', async () => {
    expect(sheet(await mount())).toMatch(/slot\s*\{[^}]*display:\s*contents/);
  });

  it('protects narrow hosts from intrinsic child overflow', async () => {
    const css = sheet(await mount());
    expect(css).toMatch(/\.root ::slotted\(\*\)\s*\{[^}]*min-inline-size:\s*0/);
    expect(css).toMatch(/\.root ::slotted\(\*\)\s*\{[^}]*max-inline-size:\s*100%/);
    expect(css).toMatch(/\.root ::slotted\(\*\)\s*\{[^}]*box-sizing:\s*border-box/);
  });

  it('maps every gap to the shared space scale', async () => {
    const css = sheet(await mount());
    for (const gap of FLEX_GAPS) {
      if (gap === 'none') {
        expect(css).toMatch(/\[gap='none'\]\) \.root \{\s*gap:\s*0;/);
      } else {
        expect(css).toMatch(
          new RegExp(`\\[gap='${gap}'\\]\\) \\.root \\{\\s*gap:\\s*var\\(--aui-space-${gap},`),
        );
      }
    }
  });

  it('paints no surface and adds no semantics', async () => {
    const el = await mount();
    const root = el.shadowRoot?.querySelector('.root');
    const rootCss = /\.root\s*\{([^}]*)\}/.exec(sheet(el))?.[1] ?? '';
    expect(root?.getAttribute('role')).toBeNull();
    expect(rootCss).not.toMatch(/(?:^|;)\s*(?:background(?:-[\w-]+)?|border(?:-[\w-]+)?|padding(?:-[\w-]+)?)\s*:/);
  });
});

describe('Flex value safety', () => {
  it.each([
    ['direction', 'horizontal', 'row'],
    ['gap', '13px', '3'],
    ['align', 'middle', 'stretch'],
    ['justify', 'space-between', 'start'],
    ['wrap', 'yes', 'nowrap'],
  ])('normalises invalid %s values', async (property, invalid, fallback) => {
    const el = await mount({ [property]: invalid } as Partial<Flex>);
    expect(el[property as keyof Flex]).toBe(fallback);
    expect(el.getAttribute(property)).toBe(fallback);
  });

  it('preserves every supported closed value', async () => {
    const values = {
      direction: FLEX_DIRECTIONS,
      gap: FLEX_GAPS,
      align: FLEX_ALIGNMENTS,
      justify: FLEX_JUSTIFICATIONS,
      wrap: FLEX_WRAPS,
    } as const;
    for (const [property, options] of Object.entries(values)) {
      for (const option of options) {
        const el = await mount({ [property]: option } as Partial<Flex>);
        expect(el[property as keyof Flex]).toBe(option);
        el.remove();
      }
    }
  });
});

describe('Flex accessibility and catalog entry', () => {
  it('is axe-clean in all designed states', async () => {
    const failures: string[] = [];
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      const el = await mount({ state });
      const results = await axe.run(el, {
        rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
      });
      failures.push(...results.violations.map((violation) => `[${state}] ${violation.id}`));
      el.remove();
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('declares and describes its complete surface contract', () => {
    expect(FlexEntry.acceptsChildren).toBe(true);
    expect(FlexEntry.parts).toEqual(['root', 'state', 'state-glyph', 'state-action']);
    expect(FlexEntry.personalization).toBeNull();
    expect(Object.keys(FlexEntry.events)).toEqual([]);
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready']) {
      expect(FlexEntry.states[state as 'loading']).toBeDefined();
    }
    for (const schema of Object.values(FlexEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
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
