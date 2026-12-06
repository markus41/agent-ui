// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import axe from 'axe-core';
import './simple-grid.js';
import {
  SIMPLE_GRID_COLUMNS,
  SIMPLE_GRID_GAPS,
  SimpleGridEntry,
  type SimpleGrid,
} from './simple-grid.js';

async function mount(props: Partial<SimpleGrid> = {}): Promise<SimpleGrid> {
  const el = document.createElement('aui-simple-grid') as SimpleGrid;
  Object.assign(el, props);
  for (const label of ['Alpha', 'Beta', 'Gamma']) {
    const child = document.createElement('article');
    child.textContent = label;
    el.append(child);
  }
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function sheet(el: SimpleGrid): string {
  return [...(el.shadowRoot?.querySelectorAll('style') ?? [])]
    .map((style) => style.textContent)
    .join('\n');
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('SimpleGrid layout', () => {
  it('offers only one through four columns and auto-fit', () => {
    expect(SIMPLE_GRID_COLUMNS).toEqual(['auto-fit', '1', '2', '3', '4']);
  });

  it('keeps auto-fit tracks inside narrow hosts and promotes slotted children', async () => {
    const css = sheet(await mount());
    expect(css).toMatch(/repeat\(auto-fit,\s*minmax\(min\(240px,\s*100%\),\s*1fr\)\)/);
    expect(css).toMatch(/:host\s*\{[^}]*min-inline-size:\s*0/);
    expect(css).toMatch(/\.root\s*\{[^}]*min-inline-size:\s*0/);
    expect(css).toMatch(/slot\s*\{[^}]*display:\s*contents/);
    expect(css).toMatch(/::slotted\(\*\)\s*\{[^}]*max-inline-size:\s*100%/);
  });

  it('maps every supported gap to a token with a literal fallback', async () => {
    const css = sheet(await mount());
    for (const gap of SIMPLE_GRID_GAPS) {
      if (gap === 'none') {
        expect(css).toMatch(/\[gap='none'\]\) \.root \{ gap: 0; \}/);
      } else {
        expect(css).toMatch(
          new RegExp(`gap:\\s*var\\(--aui-space-${gap},\\s*\\d+px\\)`),
        );
      }
    }
  });

  it('normalises unsupported values to documented defaults', async () => {
    const el = await mount({ columns: '8', gap: 'huge' } as unknown as Partial<SimpleGrid>);
    expect(el.columns).toBe('auto-fit');
    expect(el.gap).toBe('4');
    expect(el.getAttribute('columns')).toBe('auto-fit');
    expect(el.getAttribute('gap')).toBe('4');
  });
});

describe('SimpleGrid contract', () => {
  it('is semantic-neutral and axe-clean with real children', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('role')).toBeNull();
    const results = await axe.run(el, {
      rules: { 'color-contrast': { enabled: false }, 'target-size': { enabled: false } },
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });

  it('publishes children, states, parts, preview, and described props', () => {
    expect(SimpleGridEntry.acceptsChildren).toBe(true);
    expect(SimpleGridEntry.parts).toEqual(['root', 'state', 'state-glyph', 'state-action']);
    expect(SimpleGridEntry.personalization).toBeNull();
    expect(SimpleGridEntry.preview!.props).toEqual({
      columns: 'auto-fit',
      gap: '4',
      state: 'ready',
    });
    for (const schema of Object.values(SimpleGridEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready']) {
      expect(SimpleGridEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('shows a block silhouette while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-block')).not.toBeNull();
  });

  it('keeps its tiles on screen while streaming, with the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps its tiles on screen while offline, marked stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state[data-kind="offline"]')).not.toBeNull();
  });
});
