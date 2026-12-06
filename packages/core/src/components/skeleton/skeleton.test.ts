// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom, for the same reason the motion-contract
 * guard uses it: happy-dom supports adoptedStyleSheets, so Lit never emits a
 * <style> element into the shadow root and the stylesheet assertions below
 * would read an empty string and pass while checking nothing.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import './skeleton.js';
import { SkeletonEntry, SKELETON_SHAPES, type Skeleton } from './skeleton.js';

async function mount(props: Partial<Skeleton> = {}): Promise<Skeleton> {
  const el = document.createElement('aui-skeleton') as Skeleton;
  Object.assign(el, props);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function lines(el: Skeleton): HTMLElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLElement>('.line') ?? [])];
}

function emittedParts(el: Skeleton): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

describe('Skeleton element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws one row per line, in the requested count', async () => {
    const el = await mount({ lines: 4 });
    expect(lines(el)).toHaveLength(4);
  });

  it('is invisible to a screen reader — the surface around it announces the wait', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('holds nothing focusable, so aria-hidden cannot strand a control', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
  });

  it('clamps a count of zero or less to a single row', async () => {
    // Zero rows would be an empty box that still occupies its margins — worse
    // than the layout jump the placeholder exists to prevent.
    for (const count of [0, -3]) {
      const el = await mount({ lines: count });
      expect(lines(el)).toHaveLength(1);
      el.remove();
    }
  });

  it('clamps an unbounded count rather than painting a screen of grey', async () => {
    const el = await mount({ lines: 900 });
    expect(lines(el)).toHaveLength(12);
  });

  it('survives a count that is not a number at all', async () => {
    const el = await mount({ lines: Number.NaN });
    expect(lines(el)).toHaveLength(1);
  });

  it('reflects each shape so the stylesheet recipe can match it', async () => {
    for (const shape of SKELETON_SHAPES) {
      const el = await mount({ shape });
      expect(el.getAttribute('shape')).toBe(shape);
      el.remove();
    }
  });

  it('coerces an unrecognised shape to text rather than drawing zero-size rows', async () => {
    const el = await mount({ shape: 'square' as Skeleton['shape'] });
    expect(el.shape).toBe('text');
    expect(el.getAttribute('shape')).toBe('text');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'shimmering' as Skeleton['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(lines(el)).toHaveLength(0);
  });

  it('keeps its own rows under the notice while arriving, so the box does not move', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): a placeholder that itself grows the moment it starts loading
    // defeats its own purpose, so `renderReady()`'s rows are the spacer.
    const loading = await mount({ state: 'loading' });
    const spacer = loading.shadowRoot?.querySelector('.root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved .root')).not.toBeNull();
    expect(streaming.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
  });
});

describe('Skeleton stylesheet', () => {
  it('drops the sweep AND its gradient under reduced motion, leaving a flat fill', async () => {
    // `animation: none` alone would freeze the highlight mid-bar, which reads
    // as a rendering fault rather than a placeholder.
    const el = await mount();
    const css = [...(el.shadowRoot?.querySelectorAll('style') ?? [])]
      .map((style) => style.textContent ?? '')
      .join('\n');
    expect(css).toContain('@keyframes');
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('animation: none');
    expect(reduced).toContain('background-image: none');
  });
});

describe('Skeleton entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(SkeletonEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(SkeletonEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('emits nothing and projects nothing — it is a drawing, not a container', () => {
    expect(Object.keys(SkeletonEntry.events)).toEqual([]);
    expect(SkeletonEntry.acceptsChildren).toBe(false);
  });

  it('emits exactly the parts it declares, and declares exactly what it emits', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const shape of SKELETON_SHAPES) {
        const el = await mount({ state, shape });
        for (const part of emittedParts(el)) seen.add(part);
        el.remove();
      }
    }
    expect([...seen].sort()).toEqual([...SkeletonEntry.parts].sort());
  });
});
