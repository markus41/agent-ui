// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom, for the reason separator.test.ts gives:
 * happy-dom supports adoptedStyleSheets, so Lit never emits a <style> into the
 * shadow root and every stylesheet assertion below would read an empty string
 * and pass while checking nothing.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import axe from 'axe-core';
import './stack.js';
import {
  StackEntry,
  STACK_DIRECTIONS,
  STACK_GAPS,
  STACK_ALIGNMENTS,
  STACK_JUSTIFICATIONS,
  type Stack,
} from './stack.js';

/** See progress.test.ts for why these two rules are disabled by name. */
const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function axeViolations(el: Element): Promise<string[]> {
  const results = await axe.run(el, {
    rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

async function mount(props: Partial<Stack> = {}, childCount = 3): Promise<Stack> {
  const el = document.createElement('aui-stack') as Stack;
  Object.assign(el, props);
  for (let i = 0; i < childCount; i++) {
    const kid = document.createElement('span');
    kid.textContent = `item ${i + 1}`;
    el.append(kid);
  }
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function sheet(el: Stack): string {
  return [...(el.shadowRoot?.querySelectorAll('style') ?? [])].map((s) => s.textContent).join('\n');
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('Stack layout mechanism', () => {
  it('gives the slot display:contents, or the whole layout silently disappears', async () => {
    // THE load-bearing rule. Slotted nodes take their layout box from where the
    // <slot> sits, so without this the <slot> is the single flex item, all
    // children collapse inside it, and `gap` has nothing to sit between. The
    // component still renders, still passes every other assertion in this file,
    // and lays out nothing. Asserted on the stylesheet text because jsdom does
    // not do layout -- there is no computed geometry here to measure instead.
    const el = await mount();
    expect(sheet(el)).toMatch(/slot\s*\{[^}]*display:\s*contents/);
  });

  it('bounds itself and projected content inside narrow hosts', async () => {
    const css = sheet(await mount());
    expect(css).toMatch(/:host\s*\{[^}]*min-inline-size:\s*0/);
    expect(css).toMatch(/\.root\s*\{[^}]*min-inline-size:\s*0/);
    expect(css).toMatch(/\.root ::slotted\(\*\)\s*\{[^}]*max-inline-size:\s*100%/);
  });

  it('puts the gap on the flex container, not on the children', async () => {
    // Children must stay free of layout concerns: a Stack that reached into
    // ::slotted(*) with margins would fight any component that has margins of
    // its own, and the last-child cancellation that follows is the oldest bug
    // in list spacing.
    const css = sheet(await mount());
    expect(css).toMatch(/\.root\s*\{[^}]*gap:\s*var\(--aui-space-4,/);
    expect(css).not.toMatch(/::slotted\([^)]*\)\s*\{[^}]*margin/);
  });

  it('maps every gap name onto the space scale and nothing else', async () => {
    // Asserted against the space tokens directly, because that is what the
    // stylesheet now declares. An earlier draft routed every variant through a
    // private `--stack-gap`, which read better and which
    // `tools/guards/token-coverage.test.ts` correctly rejected: a custom
    // property that is not a contract token is invisible to the token layer,
    // so nothing downstream could tell it from a token silently dropped from
    // the contract.
    const css = sheet(await mount());
    for (const gap of STACK_GAPS) {
      if (gap === 'none') {
        expect(css, 'none must be a literal 0, not a scale step').toMatch(
          /\[gap='none'\]\) \.root \{\s*gap:\s*0;/,
        );
        continue;
      }
      expect(css, `gap="${gap}" must resolve to --aui-space-${gap}`).toMatch(
        new RegExp(`\\[gap='${gap}'\\]\\) \\.root \\{\\s*gap:\\s*var\\(--aui-space-${gap},`),
      );
    }
  });
});

describe('Stack value normalisation', () => {
  it.each([
    ['direction', 'vertical', 'column'],
    ['gap', '99', '4'],
    ['align', 'middle', 'stretch'],
    ['justify', 'space-between', 'start'],
  ])('rewrites an unrecognised %s (%s) to the documented default', async (prop, bad, want) => {
    // Each of these is a value a consumer plausibly reaches for -- "vertical"
    // instead of "column", "space-between" instead of "between" -- and each
    // matches no attribute selector, so the browser default applies and the
    // mistake reads as a deliberate design in every screenshot.
    const el = await mount({ [prop]: bad } as Partial<Stack>);
    expect(el[prop as 'direction']).toBe(want);
    expect(el.getAttribute(prop)).toBe(want);
  });

  it('leaves every legitimate value alone', async () => {
    for (const direction of STACK_DIRECTIONS) {
      expect((await mount({ direction })).direction).toBe(direction);
    }
    for (const align of STACK_ALIGNMENTS) {
      expect((await mount({ align })).align).toBe(align);
    }
    for (const justify of STACK_JUSTIFICATIONS) {
      expect((await mount({ justify })).justify).toBe(justify);
    }
    for (const gap of STACK_GAPS) {
      expect((await mount({ gap })).gap).toBe(gap);
    }
  });
});

describe('Stack contract', () => {
  it('paints nothing of its own', async () => {
    // A stack that also decorated itself would be two components that have to
    // be configured together. The surface belongs to whatever it sits inside.
    const css = sheet(await mount());
    const root = /\.root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    for (const forbidden of ['background', 'border', 'padding']) {
      expect(root, `.root must not set ${forbidden}`).not.toMatch(new RegExp(forbidden));
    }
  });

  it('adds no ARIA role — the meaning belongs to what is slotted in', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('role')).toBeNull();
  });

  it('is axe-clean holding real children', async () => {
    expect(await axeViolations(await mount())).toEqual([]);
  });

  it('declares every state', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready']) {
      expect(StackEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(StackEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('accepts children — a layout primitive that did not would be inert', () => {
    expect(StackEntry.acceptsChildren).toBe(true);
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
