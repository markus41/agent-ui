// @vitest-environment jsdom
/** jsdom for the same reason a11y.test.ts uses it — several state blocks draw
 *  an inline `<svg>` glyph, and happy-dom drops comment nodes inside `<svg>`. */
import { describe, it, expect, beforeAll } from 'vitest';
import { css, html, nothing, type TemplateResult } from 'lit';
import { getCatalog, REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { SurfaceElement, type SurfaceStateCopy } from '../../packages/core/src/surface-element.js';
import { stateStyles } from '../../packages/core/src/state-styles.js';
import { loadRealCatalog } from './load-real-components.js';
import { mountEntry } from './a11y-harness.js';

beforeAll(loadRealCatalog);

/**
 * The state design language guard.
 *
 * `state-completeness` asserts a component DECLARES five states.
 * `motion-contract` asserts a component that animates also has a
 * reduced-motion block SOMEWHERE in its sheet. Neither asks the question a
 * person asks looking at the screen: can I tell these five states apart?
 *
 * Before this, every non-ready state rendered the same three lines of text.
 * `loading` and `empty` were the same grey block, `streaming` showed nothing
 * moving, and `error` and `offline` differed only in their words. So this
 * guard asserts the SHAPE of each state, per component, from the DOM the
 * catalog renderer actually produces:
 *
 *  - every state block carries `data-kind`, which is what the shared
 *    stylesheet keys every tone rule on;
 *  - `loading` draws a skeleton silhouette, not a glyph;
 *  - `streaming` draws the live indicator, because the one thing streaming
 *    must not do is look finished;
 *  - `error` and `offline` carry their tone — the glyph, and for `offline` the
 *    stale marker — and the sheet ties that kind to the danger/warning role;
 *  - the action is a real `<button>` that reports `aui-state-action`;
 *  - and every `@keyframes` is switched off for the selector that USES it,
 *    which is the half `motion-contract` cannot see.
 *
 * It is manifest-driven: it iterates `getCatalog()`, so a new component is
 * covered the day it is registered and cannot opt out.
 */

/** The `part="state"` block, however the component composed it. */
function stateBlock(root: ParentNode): HTMLElement | null {
  return root.querySelector<HTMLElement>('[part~="state"]');
}

function has(root: ParentNode, selector: string): boolean {
  return root.querySelector(selector) !== null;
}

const SKELETON_PRIMITIVES = '.sk-line, .sk-block, .sk-circle';

/**
 * Everything wrong with ONE rendered state block, as sentences.
 *
 * Exported shape-wise as a pure function of the DOM so the fixture at the
 * bottom of this file can prove it red against the block this repo used to
 * render, without planting a violation in a real component.
 */
export function stateDesignFailures(block: HTMLElement | null, kind: string): string[] {
  const problems: string[] = [];
  if (block === null) return ['renders no part="state" block at all'];
  if (block.getAttribute('data-kind') !== kind) {
    problems.push(`state block data-kind is "${block.getAttribute('data-kind')}", not "${kind}"`);
  }

  // One required mark per kind. A component may show the full block or the
  // compact notice a component keeping content on screen uses instead; the
  // marks are the same either way, which is what makes this checkable without
  // the guard knowing which form a component chose.
  //
  // A component may also replace the default silhouette with one shaped like
  // its own ready layout; either way it is built from the shared primitives,
  // and a part whose name carries "skeleton" is the declared-silhouette escape.
  const MARKS: Record<string, { selector: string; missing: string }> = {
    loading: {
      selector: `${SKELETON_PRIMITIVES}, [part*="skeleton"], .state-skeleton`,
      missing: 'loading draws no skeleton primitive or declared silhouette',
    },
    streaming: {
      selector: '.state-dots',
      missing: 'streaming draws no live indicator (.state-dots)',
    },
    empty: { selector: '[part~="state-glyph"]', missing: 'empty draws no part="state-glyph"' },
    error: { selector: '[part~="state-glyph"]', missing: 'error draws no part="state-glyph"' },
    offline: {
      // `:not([hidden])` is load-bearing: the block always EMITS the marker and
      // hides it outside `offline`, because a trailing `${…}` binding is the
      // one template position happy-dom mis-parses. A bare `.state-stale`
      // check would therefore pass in every state and discriminate nothing.
      selector: '.state-stale:not([hidden])',
      missing: 'offline carries no visible stale marker (.state-stale)',
    },
  };
  const mark = MARKS[kind];
  if (mark && !has(block, mark.selector)) problems.push(mark.missing);
  if (kind !== 'offline' && has(block, '.state-stale:not([hidden])')) {
    problems.push(`${kind} shows the stale marker, which belongs to offline alone`);
  }

  const action = block.querySelector('.state-action');
  if (action !== null) {
    if (action.tagName !== 'BUTTON') {
      problems.push(`the action is a <${action.tagName.toLowerCase()}>, not a button`);
    } else if (action.getAttribute('type') !== 'button') {
      problems.push('the action button has no type="button" and would submit a form');
    }
    if (action.getAttribute('part') !== 'state-action') {
      problems.push('the action is not exposed as part="state-action"');
    }
  }
  return problems;
}

/** Every `<style>` Lit landed in this shadow root, comments removed. */
function sheetOf(root: ShadowRoot): string {
  return [...root.querySelectorAll('style')]
    .map((style) => style.textContent ?? '')
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '');
}

/** The body of every `@media (prefers-reduced-motion: reduce)` block. */
function reducedMotionBlocks(css: string): string {
  let out = '';
  const marker = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/g;
  for (const match of css.matchAll(marker)) {
    let depth = 1;
    let i = match.index + match[0].length;
    const start = i;
    for (; i < css.length && depth > 0; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
    }
    out += `${css.slice(start, i - 1)}\n`;
  }
  return out;
}

/** Individual selectors of every rule in `css` whose body matches `test`. */
function selectorsOfRules(css: string, test: RegExp): Set<string> {
  const found = new Set<string>();
  for (const match of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    if (!test.test(match[2]!)) continue;
    for (const selector of match[1]!.split(',')) {
      const trimmed = selector.trim();
      if (trimmed) found.add(trimmed);
    }
  }
  return found;
}

/** `css` with every `@keyframes name { … }` block removed. */
function withoutKeyframeBodies(css: string): string {
  let out = '';
  let i = 0;
  for (;;) {
    const at = css.indexOf('@keyframes', i);
    if (at === -1) {
      out += css.slice(i);
      return out;
    }
    out += css.slice(i, at);
    let depth = 0;
    let j = css.indexOf('{', at);
    for (; j < css.length; j++) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}') {
        depth--;
        if (depth === 0) {
          j++;
          break;
        }
      }
    }
    i = j;
  }
}

/**
 * Animations the sheet declares whose USER is not switched off under reduced
 * motion.
 *
 * This is the half `motion-contract` cannot see. That guard asks "does a sheet
 * with `@keyframes` have a reduced-motion block at all", which one animation
 * satisfies for every other animation in the same file. This asks, per
 * animation: is the selector that runs it named in the reduced-motion block?
 */
export function unstoppedAnimations(css: string): string[] {
  const rules = withoutKeyframeBodies(css);
  const stopped = new Set<string>();
  for (const selector of selectorsOfRules(reducedMotionBlocks(css), /./)) stopped.add(selector);

  const uncovered: string[] = [];
  for (const match of css.matchAll(/@keyframes\s+([A-Za-z0-9_-]+)/g)) {
    const name = match[1]!;
    const users = selectorsOfRules(
      rules,
      new RegExp(`animation(?:-name)?\\s*:[^;]*\\b${name}\\b`),
    );
    if (users.size === 0) {
      uncovered.push(`@keyframes ${name} is declared but nothing runs it`);
      continue;
    }
    if (![...users].some((selector) => stopped.has(selector))) {
      uncovered.push(
        `@keyframes ${name} runs on ${[...users].join(', ')} and no reduced-motion rule names any of them`,
      );
    }
  }
  return uncovered;
}

/**
 * Entries whose `part="state"` is deliberately wordless.
 *
 * `aui-spacer` is a layout gap. It emits an empty hidden state block so a
 * consumer's `::part(state)` selector still resolves, and there is nothing to
 * give shape to — a glyph on a spacer would be a decoration announcing
 * nothing. Held in both directions below, so the list cannot rot into a place
 * people put components to make this guard quiet.
 */
const WORDLESS_STATE_BLOCKS = ['Spacer'];

describe('state design language', () => {
  it('polices a real, non-empty catalog', () => {
    expect(getCatalog().length).toBeGreaterThanOrEqual(5);
    expect(REQUIRED_STATES.length).toBe(5);
  });

  it('every wordless state block really is wordless — the exemption cannot rot', async () => {
    for (const name of WORDLESS_STATE_BLOCKS) {
      const entry = getCatalog().find((candidate) => candidate.name === name);
      expect(entry, `${name} is exempt but is not in the catalog`).toBeDefined();
      const surface = await mountEntry(entry!, 'error');
      const block = stateBlock(surface.root);
      expect(block, `${name} is exempt but renders no state block`).not.toBeNull();
      expect(
        block!.querySelector('.state-title'),
        `${name} now renders state copy — delete its exemption`,
      ).toBeNull();
      surface.cleanup();
    }
  });

  it('every component gives every non-ready state its own shape', async () => {
    const failures: string[] = [];
    let checked = 0;
    for (const entry of getCatalog()) {
      if (WORDLESS_STATE_BLOCKS.includes(entry.name)) continue;
      for (const state of REQUIRED_STATES) {
        const surface = await mountEntry(entry, state);
        for (const problem of stateDesignFailures(stateBlock(surface.root), state)) {
          failures.push(`${entry.name} [${state}] ${problem}`);
        }
        surface.cleanup();
        checked += 1;
      }
    }
    // Non-vacuity: the sweep is components x the five required states, and a
    // loop that silently produced fewer mounts would report zero failures for
    // the wrong reason.
    expect(checked).toBe((getCatalog().length - WORDLESS_STATE_BLOCKS.length) * 5);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60_000);

  it('every state action is a button that reports aui-state-action', async () => {
    // `empty` is the state the voice rules REQUIRE an action on
    // (`assertStateCopy`), so it is the one state guaranteed to render one.
    const failures: string[] = [];
    let pressed = 0;
    for (const entry of getCatalog()) {
      if (WORDLESS_STATE_BLOCKS.includes(entry.name)) continue;
      const surface = await mountEntry(entry, 'empty');
      const action = stateBlock(surface.root)?.querySelector<HTMLButtonElement>('.state-action');
      if (!action) {
        failures.push(`${entry.name} renders no action on its empty state`);
        surface.cleanup();
        continue;
      }
      const seen: CustomEvent[] = [];
      // Listened for on the DOCUMENT, not the host: composed + bubbling is the
      // contract, and a listener on the host would pass even if the event
      // never crossed the shadow boundary.
      const listener = (event: Event) => seen.push(event as CustomEvent);
      document.addEventListener('aui-state-action', listener);
      action.click();
      document.removeEventListener('aui-state-action', listener);

      if (seen.length !== 1) {
        failures.push(`${entry.name} dispatched ${seen.length} aui-state-action events, not 1`);
      } else {
        const detail = seen[0]!.detail as { state?: string; action?: string };
        if (detail.state !== 'empty') failures.push(`${entry.name} reported state "${detail.state}"`);
        if (detail.action !== action.textContent?.trim()) {
          failures.push(`${entry.name} reported action "${detail.action}", not its own label`);
        }
        pressed += 1;
      }
      surface.cleanup();
    }
    expect(pressed).toBe(getCatalog().length - WORDLESS_STATE_BLOCKS.length);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60_000);

  it('a loading silhouette is built from the shared primitives and says nothing', async () => {
    // A silhouette lives inside `aria-hidden` and stands in for content that
    // has not arrived. Anything in it that is not one of the four primitives
    // is either a shape with no reduced-motion or forced-colours fallback, or
    // — worse — words a screen reader will never reach.
    const PRIMITIVE = /^sk-(line|block|circle|row)$/;
    const failures: string[] = [];
    let withSilhouette = 0;
    for (const entry of getCatalog()) {
      if (WORDLESS_STATE_BLOCKS.includes(entry.name)) continue;
      const surface = await mountEntry(entry, 'loading');
      const skeleton = stateBlock(surface.root)?.querySelector('.state-skeleton');
      if (skeleton) {
        withSilhouette += 1;
        for (const node of skeleton.querySelectorAll('*')) {
          const classes = [...node.classList];
          if (!classes.some((name) => PRIMITIVE.test(name))) {
            failures.push(`${entry.name}: <${node.tagName.toLowerCase()} class="${classes.join(' ')}"> is not a skeleton primitive`);
          }
        }
        if ((skeleton.textContent ?? '').trim() !== '') {
          failures.push(`${entry.name}: its silhouette carries text, which no reader will ever hear`);
        }
      }
      surface.cleanup();
    }
    expect(withSilhouette).toBeGreaterThan(getCatalog().length / 2);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60_000);

  it('a component whose ready layout leads with a round mark draws one in its silhouette', async () => {
    // The point of a vocabulary of primitives is that a placeholder is the
    // SHAPE of the thing it stands in for. Three generic lines where a
    // portrait and a name are coming is a layout jump with extra steps, and it
    // is the failure this rule catches: a component that renders a round lead
    // — an avatar, an image, a timeline marker — must say so while loading.
    //
    // Manifest-driven and derived from the component's OWN ready DOM, so a new
    // entry with an avatar is covered the day it is registered, and an entry
    // that stops drawing one stops being asked.
    const ROUND_LEAD = 'img, [part~="avatar"], [part~="marker"]';
    const failures: string[] = [];
    let checked = 0;
    for (const entry of getCatalog()) {
      if (WORDLESS_STATE_BLOCKS.includes(entry.name)) continue;
      const ready = await mountEntry(entry, 'ready');
      const leadsRound = has(ready.root, ROUND_LEAD);
      ready.cleanup();
      if (!leadsRound) continue;
      checked += 1;
      const surface = await mountEntry(entry, 'loading');
      const skeleton = stateBlock(surface.root)?.querySelector('.state-skeleton');
      if (skeleton && !has(skeleton, '.sk-circle')) {
        failures.push(
          `${entry.name} draws a round lead when ready but a generic silhouette while loading — override renderLoading() with .sk-circle`,
        );
      }
      surface.cleanup();
    }
    // Non-vacuity: a selector that stopped matching anything would make this
    // pass while asking nothing of anyone.
    expect(checked).toBeGreaterThan(0);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60_000);

  it('the shared stylesheet ties error to danger and offline to warning', () => {
    // The tone a person reads is a colour, and a colour is only a token here.
    const sheet = stateStyles.cssText;
    expect(sheet).toMatch(/\.state\[data-kind='error'\][^{]*\{[^}]*--aui-color-danger/);
    expect(sheet).toMatch(/\.state\[data-kind='offline'\][^{]*\{[^}]*--aui-color-warning/);
    expect(sheet).toContain('.state-dots');
    expect(sheet).toContain('.sk-line');
  });

  it('every animation any component runs is switched off for the selector that runs it', async () => {
    const failures: string[] = [];
    let withKeyframes = 0;
    for (const entry of getCatalog()) {
      const surface = await mountEntry(entry, 'ready');
      const sheet = sheetOf(surface.root);
      surface.cleanup();
      if (!sheet.includes('@keyframes')) continue;
      withKeyframes += 1;
      for (const problem of unstoppedAnimations(sheet)) failures.push(`${entry.name}: ${problem}`);
    }
    expect(withKeyframes).toBeGreaterThan(0);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60_000);
});

/**
 * The block this repo rendered before the design language existed.
 *
 * Kept as a fixture rather than as a violation planted in a real component:
 * it proves the guard's predicates in the RED direction permanently, and a
 * change that made them vacuous fails here rather than passing everywhere.
 */
const FIXTURE_COPY = {
  loading: { title: 'Loading' },
  streaming: { title: 'Still arriving' },
  empty: { title: 'Nothing here', action: 'Add one' },
  error: { title: 'Could not load this fixture' },
  offline: { title: 'Showing the last state received' },
  ready: { title: 'Fixture' },
} as const satisfies SurfaceStateCopy;

class PlainStateFixture extends SurfaceElement {
  static override styles = [stateStyles, css``];
  static override stateCopy: SurfaceStateCopy = FIXTURE_COPY;

  protected override renderReady(): TemplateResult {
    return html`<div class="root" part="root">fixture</div>`;
  }

  protected override renderStateBlock(kind = this.stateKind): TemplateResult {
    const copy = PlainStateFixture.stateCopy[kind];
    return html`<div class="state" part="state" data-kind=${kind}>
      <span class="state-title">${copy.title}</span>
      ${copy.action !== undefined ? html`<span class="state-action">${copy.action}</span>` : nothing}
    </div>`;
  }
}
customElements.define('probe-plain-state', PlainStateFixture);

describe('state design language — the red proof', () => {
  async function mountFixture(state: string): Promise<PlainStateFixture> {
    const element = document.createElement('probe-plain-state') as PlainStateFixture;
    element.setAttribute('state', state);
    document.body.append(element);
    await element.updateComplete;
    return element;
  }

  it.each([
    ['loading', 'skeleton'],
    ['streaming', 'live indicator'],
    ['error', 'state-glyph'],
    ['offline', 'stale marker'],
  ])('rejects the old plain block in %s (%s missing)', async (state) => {
    const element = await mountFixture(state);
    const problems = stateDesignFailures(stateBlock(element.shadowRoot!), state);
    element.remove();
    expect(problems.length, `the plain block passed for ${state}`).toBeGreaterThan(0);
  });

  it('rejects an action rendered as a span rather than a button', async () => {
    const element = await mountFixture('empty');
    const problems = stateDesignFailures(stateBlock(element.shadowRoot!), 'empty');
    element.remove();
    expect(problems.join('\n')).toContain('not a button');
  });

  it('rejects an animation whose reduced-motion block covers a different selector', () => {
    const covered = `.a { animation: spin 1s; } @media (prefers-reduced-motion: reduce) { .a { animation: none; } } @keyframes spin { to { opacity: 0; } }`;
    const uncovered = `.a { animation: spin 1s; } @media (prefers-reduced-motion: reduce) { .b { animation: none; } } @keyframes spin { to { opacity: 0; } }`;
    expect(unstoppedAnimations(covered)).toEqual([]);
    expect(unstoppedAnimations(uncovered)).toHaveLength(1);
  });
});
