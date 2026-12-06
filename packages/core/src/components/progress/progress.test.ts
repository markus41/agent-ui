// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom, for the same reason the motion-contract
 * guard uses it: happy-dom supports adoptedStyleSheets, so Lit never emits a
 * <style> element into the shadow root and the stylesheet assertions below
 * would read an empty string and pass while checking nothing.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import axe from 'axe-core';
import './progress.js';
import {
  ProgressEntry,
  PROGRESS_LABEL_LIMIT,
  PROGRESS_SIZES,
  PROGRESS_TONES,
  type Progress,
} from './progress.js';

/**
 * The two rules jsdom cannot evaluate, disabled by name and for the reasons
 * `tools/guards/a11y-harness.ts` gives: `color-contrast` needs rendered pixels
 * (covered structurally by the contrast guard and the raw-colour ban), and
 * `target-size` needs a real box model. Restated here rather than imported
 * because that harness lives outside this package's project graph; the central
 * sweep is still the enforcing run, and this is the one that fails first.
 */
const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function axeViolations(el: Element): Promise<string[]> {
  const results = await axe.run(el, {
    rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

async function mount(props: Partial<Progress> = {}): Promise<Progress> {
  const el = document.createElement('aui-progress') as Progress;
  Object.assign(el, { label: 'Copying your SharePoint files', value: 43, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function bar(el: Progress): Element | null {
  return el.shadowRoot?.querySelector('[role="progressbar"]') ?? null;
}

function stylesheetOf(el: Progress): string {
  // Lit puts component CSS in `adoptedStyleSheets` (constructable stylesheets),
  // NOT in <style> elements, so a <style> query alone finds nothing and every
  // `toContain` below fails for a reason that has nothing to do with the CSS.
  // The LAST adopted sheet only. `static styles` is now
  // `[stateStyles, ownSheet]`, and every assertion below is about what THIS
  // component wrote — a scan that swept the shared state stylesheet too would
  // report the base class's rules as the component's own.
  const adopted = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
    .slice(-1)
    .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
    .join('\n');
  const inline = [...(el.shadowRoot?.querySelectorAll('style') ?? [])]
    .slice(-1)
    .map((style) => style.textContent ?? '')
    .join('\n');
  // Comments stripped, because this file's own prose NAMES the techniques it
  // rejects ("`inset-inline-start`, never `translateX`") — and a scan that
  // reads them matches the explanation instead of the declaration. Caught
  // exactly that way: the negative assertion below failed against a comment.
  return `${adopted}\n${inline}`.replace(/\/\*[\s\S]*?\*\//g, '');
}

function emittedParts(el: Progress): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

describe('Progress element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('names the bar with the visible label rather than a duplicated aria-label', async () => {
    const el = await mount();
    const labelledBy = bar(el)?.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(bar(el)?.getAttribute('aria-label')).toBeNull();
    // The IDREF has to resolve INSIDE this shadow root, or the name silently
    // disappears rather than being visibly wrong.
    const named = el.shadowRoot?.getElementById(labelledBy!);
    expect(named?.textContent).toBe('Copying your SharePoint files');
  });

  it('reports a determinate position with all three range attributes', async () => {
    const el = await mount({ value: 43, max: 100 });
    expect(bar(el)?.getAttribute('aria-valuenow')).toBe('43');
    expect(bar(el)?.getAttribute('aria-valuemin')).toBe('0');
    expect(bar(el)?.getAttribute('aria-valuemax')).toBe('100');
  });

  it('omits aria-valuenow ENTIRELY when indeterminate, rather than claiming zero', async () => {
    // The defect this component exists to end: a progressbar carrying
    // aria-valuenow="0" while it means "unknown" is a lie the reader repeats.
    const el = await mount({ value: null });
    expect(bar(el)?.hasAttribute('aria-valuenow')).toBe(false);
    expect(bar(el)?.getAttribute('aria-valuenow')).toBeNull();
  });

  it('says the extent is unknown in words, because omission alone is silence', async () => {
    // A reader that finds no value announces no progress at all, so the
    // omission above needs something to speak.
    const el = await mount({ value: null });
    expect(bar(el)?.getAttribute('aria-valuetext')).toBe(
      'Still working, how much is left is unknown',
    );
  });

  it('carries no aria-valuetext when the position IS known — the number speaks', async () => {
    const el = await mount({ value: 43 });
    expect(bar(el)?.hasAttribute('aria-valuetext')).toBe(false);
  });

  it.each([
    ['null', null],
    ['undefined', undefined as unknown as null],
    ['NaN', Number.NaN],
    ['positive infinity', Number.POSITIVE_INFINITY],
    ['negative infinity', Number.NEGATIVE_INFINITY],
  ])('reads %s as indeterminate, not as zero', async (_label, value) => {
    const el = await mount({ value });
    expect(bar(el)?.hasAttribute('aria-valuenow')).toBe(false);
    expect(el.hasAttribute('data-indeterminate')).toBe(true);
  });

  it('marks the host so the stylesheet can tell the two renderings apart', async () => {
    // "Indeterminate" is three prop values meaning one thing; the sweep and the
    // reduced-motion hatch both hang off this single attribute.
    const el = await mount({ value: 43 });
    expect(el.hasAttribute('data-indeterminate')).toBe(false);
    el.value = null;
    await el.updateComplete;
    expect(el.hasAttribute('data-indeterminate')).toBe(true);
  });

  it('draws the fill at the same percentage it announces', async () => {
    const el = await mount({ value: 3, max: 12 });
    expect(bar(el)?.getAttribute('aria-valuenow')).toBe('3');
    expect(bar(el)?.getAttribute('aria-valuemax')).toBe('12');
    expect(el.shadowRoot?.querySelector('.indicator')?.getAttribute('style')).toContain('25%');
  });

  it('leaves the indicator unsized while indeterminate, so the sweep owns it', async () => {
    const el = await mount({ value: null });
    expect(el.shadowRoot?.querySelector('.indicator')?.hasAttribute('style')).toBe(false);
  });

  it.each([
    ['above max', 140, 100],
    ['below zero', -20, 0],
  ])('clamps a value %s rather than overdrawing the track', async (_label, value, expected) => {
    const el = await mount({ value });
    expect(bar(el)?.getAttribute('aria-valuenow')).toBe(String(expected));
  });

  it('falls back to a max of 100 and ANNOUNCES the fallback, not the raw prop', async () => {
    // A max of zero would make every percentage Infinity. Announcing the raw
    // prop while drawing from the fallback would leave the picture and the
    // reading disagreeing about what finished means.
    for (const max of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const el = await mount({ value: 50, max });
      expect(bar(el)?.getAttribute('aria-valuemax')).toBe('100');
      expect(bar(el)?.getAttribute('aria-valuenow')).toBe('50');
      el.remove();
    }
  });

  it('prints the figure only when asked', async () => {
    const shown = await mount({ showValue: true, value: 43 });
    expect(shown.shadowRoot?.querySelector('.value')?.textContent).toBe('43%');
    shown.remove();
    const hidden = await mount({ showValue: false, value: 43 });
    expect(hidden.shadowRoot?.querySelector('.value')).toBeNull();
  });

  it('prints no figure while indeterminate, even when asked — there is none', async () => {
    const el = await mount({ showValue: true, value: null });
    expect(el.shadowRoot?.querySelector('.value')).toBeNull();
  });

  it('treats a measure with no words as the error state, not a nameless widget', async () => {
    // progressbar takes its name from the author only, so an empty label is a
    // widget a reader can only call "progress bar".
    const el = await mount({ label: '   ' });
    expect(bar(el)).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('keeps malformed or oversized labels out of the DOM', async () => {
    for (const label of [null, { unsafe: true }, 'x'.repeat(PROGRESS_LABEL_LIMIT + 1)]) {
      const el = await mount({ label: label as unknown as string });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      expect(el.shadowRoot?.querySelector('.label')?.textContent?.trim() ?? '').toBe('');
      expect(el.shadowRoot?.textContent).not.toContain('x'.repeat(PROGRESS_LABEL_LIMIT + 1));
      el.remove();
    }
  });

  it('keeps the progressbar while the host updates it, and shows the notice alone under offline', async () => {
    const el = await mount({ value: 10 });
    const progressbar = bar(el);

    el.value = 20;
    await el.updateComplete;
    expect(bar(el)).toBe(progressbar);
    expect(bar(el)?.getAttribute('aria-valuenow')).toBe('20');

    // Offline shows the designed notice ALONE: the last percent is not
    // surfaced, and the copy is written for that (see renderReady).
    el.state = 'offline';
    await el.updateComplete;
    expect(bar(el)).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');

    el.state = 'ready';
    await el.updateComplete;
    expect(bar(el)).not.toBeNull();
    expect(bar(el)?.getAttribute('aria-valuenow')).toBe('20');
    expect(el.value).toBe(20);
  });

  it('keeps the bar as an unreachable spacer while loading, so the box is the bar\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the bar stays in flow so the surface does not grow 52px the
    // moment it starts loading, hidden from readers because a reading that
    // has not landed is not a reading.
    const el = await mount({ state: 'loading' });
    const spacer = bar(el)?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state-keep.state-reserved > .state[data-kind="loading"]')).not.toBeNull();
  });

  it('lets the label establish its own bidi direction', async () => {
    const el = await mount({ label: 'نسخ ملفاتك' });
    expect(el.shadowRoot?.querySelector('.label')?.getAttribute('dir')).toBe('auto');
  });

  it('owns no control at all — it states progress, it does not stop it', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
  });

  it('coerces an unrecognised size to md rather than drawing a zero-height track', async () => {
    const el = await mount({ size: 'huge' as Progress['size'] });
    expect(el.size).toBe('md');
    expect(el.getAttribute('size')).toBe('md');
  });

  it('coerces an unrecognised tone to neutral rather than an unmapped palette', async () => {
    const el = await mount({ tone: 'chartreuse' as Progress['tone'] });
    expect(el.tone).toBe('neutral');
    expect(el.getAttribute('data-palette')).toBe('neutral');
  });

  it('re-points the palette from tone, so the stylesheet never learns the colour', async () => {
    for (const tone of PROGRESS_TONES) {
      const el = await mount({ tone });
      expect(el.getAttribute('data-palette')).toBe(tone);
      el.remove();
    }
  });

  it('reflects each size so the stylesheet recipe can match it', async () => {
    for (const size of PROGRESS_SIZES) {
      const el = await mount({ size });
      expect(el.getAttribute('size')).toBe(size);
      el.remove();
    }
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'measuring' as Progress['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('draws two skeleton lines while loading, the shape of its label row and its track', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelectorAll('.state-skeleton .sk-line').length).toBe(2);
  });

  it('draws the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });
});

describe('Progress accessibility', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is axe-clean in every designed state, determinate and indeterminate alike', async () => {
    // Indeterminate is the configuration worth sweeping explicitly: it is the
    // one that removes an ARIA attribute, and a widget that drops the wrong
    // one is exactly what axe reports.
    let checked = 0;
    const failures: string[] = [];
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const value of [43, null]) {
        const el = await mount({ state, value, showValue: true });
        for (const violation of await axeViolations(el)) failures.push(`[${state}] ${violation}`);
        el.remove();
        checked += 1;
      }
    }
    // Non-vacuity: `failures` being empty proves nothing unless the sweep ran.
    expect(checked).toBe(12);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('reports a violation when there is one — otherwise the two sweeps prove nothing', async () => {
    // The sweeps above are clean lists. A misconfigured axe.run, or one that
    // never reached inside the shadow root, would produce the same clean list
    // for the wrong reason. This is the discrimination case: a control with no
    // accessible name, checked through the identical helper.
    const probe = document.createElement('div');
    probe.innerHTML = '<button></button>';
    document.body.append(probe);
    expect(await axeViolations(probe)).not.toEqual([]);
    probe.remove();
  });

  it('is axe-clean across every size and tone', async () => {
    const failures: string[] = [];
    for (const size of PROGRESS_SIZES) {
      for (const tone of PROGRESS_TONES) {
        const el = await mount({ size, tone });
        for (const violation of await axeViolations(el)) failures.push(`[${size}/${tone}] ${violation}`);
        el.remove();
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });
});

describe('Progress stylesheet', () => {
  it('fills the track with a static hatch under reduced motion instead of freezing the sweep', async () => {
    // `animation: none` alone would strand the 40%-wide bar wherever the last
    // frame left it — a determinate reading of a value nobody has. The hatch is
    // a texture no determinate fill ever wears.
    const el = await mount({ value: null });
    const css = stylesheetOf(el);
    // Non-vacuity: an unreadable stylesheet makes every toContain below fail
    // for a reason that has nothing to do with the CSS.
    expect(css.trim(), 'no stylesheet was readable at all').not.toBe('');
    expect(css).toContain('@keyframes');
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('animation: none');
    expect(reduced).toContain('transition: none');
    expect(reduced).toContain('repeating-linear-gradient');
    expect(reduced).toContain('inline-size: 100%');
  });

  it('sweeps along the inline axis, so an RTL surface runs the right way round', async () => {
    // A translateX sweep would run toward the physical right while the
    // determinate fill grew toward the logical start — one component
    // disagreeing with itself about which end is the beginning.
    const css = stylesheetOf(await mount({ value: null }));
    const keyframes = css.slice(css.indexOf('@keyframes'));
    expect(keyframes).toContain('inset-inline-start');
    expect(css).not.toMatch(/transform:\s*translate/);
  });

  it('preserves the track and indicator under forced colors', async () => {
    const css = stylesheetOf(await mount({ value: 43 }));
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
    expect(forced).toContain('CanvasText');
    expect(forced).toContain('Highlight');
    expect(forced).toContain('forced-color-adjust: none');
    expect(forced).toContain('repeating-linear-gradient');
  });
});

describe('Progress entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ProgressEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ProgressEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('emits nothing and projects nothing — it is display only', () => {
    expect(Object.keys(ProgressEntry.events)).toEqual([]);
    expect(ProgressEntry.acceptsChildren).toBe(false);
  });

  it('requires the label, so a nameless bar cannot be generated by accident', () => {
    expect(ProgressEntry.props.shape['label']?.isOptional()).toBe(false);
  });

  it('accepts a null value, because indeterminate is a value and not an omission', () => {
    expect(ProgressEntry.props.safeParse({ label: 'Copying', value: null, state: 'ready' }).success).toBe(
      true,
    );
  });

  it('rejects non-finite numbers, invalid maxima, and labels beyond the rendering bound', () => {
    const base = { label: 'Copying', value: 10, max: 100, state: 'ready' as const };
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(ProgressEntry.props.safeParse({ ...base, value }).success).toBe(false);
      expect(ProgressEntry.props.safeParse({ ...base, max: value }).success).toBe(false);
    }
    expect(ProgressEntry.props.safeParse({ ...base, max: 0 }).success).toBe(false);
    expect(
      ProgressEntry.props.safeParse({ ...base, label: 'x'.repeat(PROGRESS_LABEL_LIMIT + 1) }).success,
    ).toBe(false);
  });

  it('emits exactly the parts it declares, and declares exactly what it emits', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const size of PROGRESS_SIZES) {
        for (const value of [43, null]) {
          for (const showValue of [true, false]) {
            const el = await mount({ state, size, value, showValue });
            for (const part of emittedParts(el)) seen.add(part);
            el.remove();
          }
        }
      }
    }
    expect([...seen].sort()).toEqual([...ProgressEntry.parts].sort());
  });
});
