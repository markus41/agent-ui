// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom, for the same reason the motion-contract
 * guard uses it: happy-dom supports adoptedStyleSheets, so Lit never emits a
 * <style> element into the shadow root and the stylesheet assertions below
 * would read an empty string and pass while checking nothing.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import axe from 'axe-core';
import './separator.js';
import { SeparatorEntry, SEPARATOR_ORIENTATIONS, type Separator } from './separator.js';

/** See progress.test.ts for why these two rules are disabled by name. */
const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function axeViolations(el: Element): Promise<string[]> {
  const results = await axe.run(el, {
    rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

async function mount(props: Partial<Separator> = {}): Promise<Separator> {
  const el = document.createElement('aui-separator') as Separator;
  Object.assign(el, props);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function rule(el: Separator): Element | null {
  return el.shadowRoot?.querySelector('[role="separator"]') ?? null;
}

function emittedParts(el: Separator): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

describe('Separator element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('exists in the accessibility tree as a break, not only as a painted line', async () => {
    const el = await mount();
    expect(rule(el)).not.toBeNull();
    expect(rule(el)?.getAttribute('aria-orientation')).toBe('horizontal');
  });

  it('reports the direction it is actually drawn in', async () => {
    for (const orientation of SEPARATOR_ORIENTATIONS) {
      const el = await mount({ orientation });
      expect(rule(el)?.getAttribute('aria-orientation')).toBe(orientation);
      // Reflected too, because every geometry rule matches on the attribute.
      expect(el.getAttribute('orientation')).toBe(orientation);
      el.remove();
    }
  });

  it('names a labelled break with the visible words, through the same node', async () => {
    // `separator` takes its name from the author only — its contents are never
    // its name — so loose text inside would be seen and not read.
    const el = await mount({ label: 'Earlier today' });
    const labelledBy = rule(el)?.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(el.shadowRoot?.getElementById(labelledBy!)?.textContent).toBe('Earlier today');
  });

  it('carries no dangling aria-labelledby when there are no words', async () => {
    // An IDREF pointing at nothing is a name that silently resolves to none.
    const el = await mount();
    expect(rule(el)?.hasAttribute('aria-labelledby')).toBe(false);
    expect(el.shadowRoot?.querySelector('.label')).toBeNull();
  });

  it.each([
    ['no label at all', undefined],
    ['a label of only spaces', '   '],
  ])('draws a plain rule for %s', async (_case, label) => {
    const el = await mount(label === undefined ? {} : { label });
    expect(el.hasAttribute('data-labelled')).toBe(false);
    expect(el.shadowRoot?.querySelector('.label')).toBeNull();
  });

  it('marks the host when it has words, so the stylesheet can switch shape', async () => {
    // Unlabelled, the root IS the line; labelled, it becomes a container with
    // the line drawn either side of the words.
    const el = await mount({ label: 'or' });
    expect(el.hasAttribute('data-labelled')).toBe(true);
    el.label = '';
    await el.updateComplete;
    expect(el.hasAttribute('data-labelled')).toBe(false);
  });

  it('takes no value — it is structure, not a widget', async () => {
    const el = await mount({ label: 'or' });
    expect(rule(el)?.hasAttribute('aria-valuenow')).toBe(false);
    expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
  });

  it('coerces an unrecognised orientation to horizontal rather than drawing nothing', async () => {
    // Every geometry hangs off `:host([orientation='...'])`, so an unknown
    // value leaves a break that is present, announced, and zero-sized.
    const el = await mount({ orientation: 'diagonal' as Separator['orientation'] });
    expect(el.orientation).toBe('horizontal');
    expect(el.getAttribute('orientation')).toBe('horizontal');
    expect(rule(el)?.getAttribute('aria-orientation')).toBe('horizontal');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'dividing' as Separator['state'] });
    expect(rule(el)).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('Separator accessibility', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is axe-clean in every designed state, labelled and plain, both directions', async () => {
    const failures: string[] = [];
    let checked = 0;
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const orientation of SEPARATOR_ORIENTATIONS) {
        for (const label of ['Earlier today', '']) {
          const el = await mount({ state, orientation, label });
          for (const violation of await axeViolations(el)) {
            failures.push(`[${state}/${orientation}/${label || 'plain'}] ${violation}`);
          }
          el.remove();
          checked += 1;
        }
      }
    }
    expect(checked).toBe(24);
    expect(failures, failures.join('\n')).toEqual([]);
  });
});

describe('Separator stylesheet', () => {
  it('draws the two rules of a labelled break as pseudo-elements, not extra nodes', async () => {
    // No third and fourth element means the tree axe walks is the same
    // labelled or not, and there is nothing extra for a consumer to style
    // against by accident.
    const el = await mount({ label: 'or' });
    const css = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
      .flatMap((sheet) => [...sheet.cssRules].map((cssRule) => cssRule.cssText))
      .concat([...(el.shadowRoot?.querySelectorAll('style') ?? [])].map((s) => s.textContent ?? ''))
      .join('\n');
    expect(css.trim(), 'no stylesheet was readable at all').not.toBe('');
    expect(css).toContain('::before');
    expect(css).toContain('::after');
    expect(el.shadowRoot?.querySelector('.root')?.children).toHaveLength(1);
  });
});

describe('Separator entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(SeparatorEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(SeparatorEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('emits nothing and projects nothing — it is a break, not a container', () => {
    expect(Object.keys(SeparatorEntry.events)).toEqual([]);
    expect(SeparatorEntry.acceptsChildren).toBe(false);
  });

  it('leaves the label optional — a plain rule is the ordinary case', () => {
    expect(SeparatorEntry.props.shape['label']?.isOptional()).toBe(true);
  });

  it('emits exactly the parts it declares, and declares exactly what it emits', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const orientation of SEPARATOR_ORIENTATIONS) {
        for (const label of ['Earlier today', '']) {
          const el = await mount({ state, orientation, label });
          for (const part of emittedParts(el)) seen.add(part);
          el.remove();
        }
      }
    }
    expect([...seen].sort()).toEqual([...SeparatorEntry.parts].sort());
  });

  it('shows the break as a line silhouette while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-line')).not.toBeNull();
  });
});
