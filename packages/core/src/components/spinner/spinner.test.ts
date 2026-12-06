// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom, for the same reason the motion-contract
 * guard uses it: happy-dom supports adoptedStyleSheets, so Lit never emits a
 * <style> element into the shadow root and the stylesheet assertions below
 * would read an empty string and pass while checking nothing.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import './spinner.js';
import { SpinnerEntry, type Spinner } from './spinner.js';

async function mount(props: Partial<Spinner> = {}): Promise<Spinner> {
  const el = document.createElement('aui-spinner') as Spinner;
  Object.assign(el, { label: 'Checking your Microsoft 365 connection', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function emittedParts(el: Spinner): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

describe('Spinner element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('announces the wait as a live region carrying the words', async () => {
    const el = await mount();
    const root = el.shadowRoot?.querySelector('.root');
    expect(root?.getAttribute('role')).toBe('status');
    expect(root?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Checking your Microsoft 365 connection',
    );
  });

  it('hides the dots from the accessibility tree, so one sentence is announced', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.indicator')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.shadowRoot?.querySelectorAll('.dot')).toHaveLength(3);
  });

  it('shows the label as visible text, not only to a screen reader', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.label')?.textContent).toBe(
      'Checking your Microsoft 365 connection',
    );
  });

  it('treats a wait with no words as the error state, not a silent shape', async () => {
    // A spinner nobody can hear is invisible to a screen reader and looks
    // deliberate to everyone else — the same rule Button applies to a control
    // with no label.
    const el = await mount({ label: '   ' });
    expect(el.shadowRoot?.querySelector('.indicator')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('owns no control at all — it states a wait, it does not cancel one', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
  });

  it('coerces an unrecognised size to md rather than drawing zero-height dots', async () => {
    const el = await mount({ size: 'huge' as Spinner['size'] });
    expect(el.size).toBe('md');
    expect(el.getAttribute('size')).toBe('md');
  });

  it('reflects each size so the stylesheet recipe can match it', async () => {
    for (const size of ['sm', 'md', 'lg'] as const) {
      const el = await mount({ size });
      expect(el.getAttribute('size')).toBe(size);
      el.remove();
    }
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'spinning' as Spinner['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('draws a skeleton line while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-line')).not.toBeNull();
  });

  it('draws the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });
});

describe('Spinner stylesheet', () => {
  it('switches the animation off under reduced motion and grades the dots by hand', async () => {
    // `animation: none` alone would freeze all three dots at one opacity and
    // read as a component that failed to start. motion-contract.test.ts only
    // checks the block EXISTS; this checks it says something.
    const el = await mount();
    // Lit puts component CSS in `adoptedStyleSheets` (constructable
    // stylesheets), NOT in <style> elements — so querying for <style> finds
    // nothing and the assertion passes '' into toContain, which fails for a
    // reason that has nothing to do with the CSS. Read the adopted sheets
    // first and keep the <style> query as a fallback for any environment that
    // does not support them.
    const adopted = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    const inline = [...(el.shadowRoot?.querySelectorAll('style') ?? [])]
      .map((style) => style.textContent ?? '')
      .join('\n');
    const css = `${adopted}\n${inline}`;
    // Non-vacuity: an unreadable stylesheet makes every toContain below fail
    // for a reason that has nothing to do with the CSS, which is exactly how
    // this test first failed.
    expect(css.trim(), 'no stylesheet was readable at all').not.toBe('');
    expect(css).toContain('@keyframes');
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('animation: none');
    expect(reduced).toContain('--aui-opacity-muted');
    expect(reduced).toContain('--aui-opacity-disabled');
  });
});

describe('Spinner entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(SpinnerEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(SpinnerEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('emits nothing and projects nothing — it is display only', () => {
    expect(Object.keys(SpinnerEntry.events)).toEqual([]);
    expect(SpinnerEntry.acceptsChildren).toBe(false);
  });

  it('requires the label, so a silent spinner cannot be generated by accident', () => {
    expect(SpinnerEntry.props.shape['label']?.isOptional()).toBe(false);
  });

  it('emits exactly the parts it declares, and declares exactly what it emits', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const size of ['sm', 'md', 'lg'] as const) {
        const el = await mount({ state, size });
        for (const part of emittedParts(el)) seen.add(part);
        el.remove();
      }
    }
    expect([...seen].sort()).toEqual([...SpinnerEntry.parts].sort());
  });
});
