// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom, for the same reason separator.test.ts
 * uses it: happy-dom supports adoptedStyleSheets, so Lit never emits a <style>
 * element into the shadow root and the stylesheet assertions below would read
 * an empty string and pass while checking nothing.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import axe from 'axe-core';
import './resize-handle.js';
import {
  ResizeHandleEntry,
  RESIZE_EDGES,
  RESIZE_JUMP,
  RESIZE_STEP,
  clampSize,
  type ResizeHandle,
} from './resize-handle.js';

/** See progress.test.ts for why these two rules are disabled by name. */
const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function axeViolations(el: Element): Promise<string[]> {
  const results = await axe.run(el, {
    rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

async function mount(props: Partial<ResizeHandle> = {}): Promise<ResizeHandle> {
  const el = document.createElement('aui-resize-handle') as ResizeHandle;
  Object.assign(el, { value: 268, min: 210, max: 430, label: 'Resize the sidebar', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function seam(el: ResizeHandle): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>('[role="separator"]') ?? null;
}

/**
 * jsdom implements no PointerEvent, so the drag is driven with a MouseEvent
 * carrying the one extra field the handler reads. The handler never asks for
 * anything else off the event — no geometry, no target chain — which is why a
 * two-field stand-in is enough to exercise the real path rather than a mock of
 * it.
 */
function pointer(
  type: string,
  init: { clientX?: number; button?: number; pointerId?: number } = {},
): Event {
  const event = new MouseEvent(type, {
    bubbles: true,
    composed: true,
    cancelable: true,
    clientX: init.clientX ?? 0,
    button: init.button ?? 0,
  });
  Object.defineProperty(event, 'pointerId', { value: init.pointerId ?? 1 });
  return event;
}

/** Every width the handle reported, in order. */
function recordResizes(el: ResizeHandle): number[] {
  const seen: number[] = [];
  el.addEventListener('aui-resize-handle-resized', (event) => {
    seen.push((event as CustomEvent<{ value: number }>).detail.value);
  });
  return seen;
}

function key(el: ResizeHandle, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  seam(el)?.dispatchEvent(event);
  return event;
}

function emittedParts(el: ResizeHandle): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

describe('clampSize', () => {
  it('holds both bounds', () => {
    expect(clampSize(999, 210, 430)).toBe(430);
    expect(clampSize(1, 210, 430)).toBe(210);
    expect(clampSize(268, 210, 430)).toBe(268);
  });

  it('rounds to a whole pixel, away from zero at the half', () => {
    expect(clampSize(267.5, 210, 430)).toBe(268);
    expect(clampSize(267.4, 210, 430)).toBe(267);
  });

  it('lands anything that is not a measurement on the MINIMUM, never on zero', () => {
    // A NaN that collapsed the pane to nothing is a state a person cannot drag
    // back out of, because there is no longer a seam under the pointer.
    //
    // One rule for every non-finite value, deliberately: sending an infinity
    // to `max` instead would be a second rule that differs only for a value
    // that cannot legitimately arrive, and a special case nobody can trigger
    // is a special case nobody maintains.
    expect(clampSize(Number.NaN, 210, 430)).toBe(210);
    expect(clampSize(Number.POSITIVE_INFINITY, 210, 430)).toBe(210);
    expect(clampSize(Number.NEGATIVE_INFINITY, 210, 430)).toBe(210);
  });
});

describe('ResizeHandle element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('reports itself as a separator that CARRIES A VALUE, not an unlabelled strip', async () => {
    // The half of the window-splitter pattern that gets dropped: a focusable
    // separator with no aria-valuenow can be reached and moved, and the result
    // is never announced.
    const el = await mount();
    const control = seam(el)!;
    expect(control.getAttribute('aria-orientation')).toBe('vertical');
    expect(control.getAttribute('aria-label')).toBe('Resize the sidebar');
    expect(control.getAttribute('aria-valuenow')).toBe('268');
    expect(control.getAttribute('aria-valuemin')).toBe('210');
    expect(control.getAttribute('aria-valuemax')).toBe('430');
    expect(control.getAttribute('aria-valuetext')).toBe('268 pixels');
    expect(control.getAttribute('tabindex')).toBe('0');
  });

  it('announces the CLAMPED width when the host hands it one out of range', async () => {
    // Reporting the raw prop would make the separator announce a width the
    // drag cannot reach, which is a lie a screen reader has no way to check.
    const el = await mount({ value: 900 });
    expect(seam(el)?.getAttribute('aria-valuenow')).toBe('430');
  });

  it.each([
    ['no name at all', { label: '' }],
    ['a name of only spaces', { label: '   ' }],
    ['no width', { value: Number.NaN }],
    ['an infinite minimum', { min: Number.NEGATIVE_INFINITY }],
    ['an infinite maximum', { max: Number.POSITIVE_INFINITY }],
    ['bounds that describe no range', { min: 430, max: 210 }],
  ])('renders the error state, not a silent sliver, given %s', async (_case, props) => {
    const el = await mount(props as Partial<ResizeHandle>);
    expect(seam(el)).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('coerces an unrecognised edge to leading rather than running the drag backwards', async () => {
    const el = await mount({ edge: 'diagonal' as ResizeHandle['edge'] });
    expect(el.edge).toBe('leading');
    expect(el.getAttribute('edge')).toBe('leading');
  });
});

describe('ResizeHandle keyboard', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('nudges with an arrow and jumps with a shifted one', async () => {
    const el = await mount();
    const seen = recordResizes(el);
    key(el, { key: 'ArrowRight' });
    key(el, { key: 'ArrowLeft' });
    key(el, { key: 'ArrowRight', shiftKey: true });
    expect(seen).toEqual([268 + RESIZE_STEP, 268 - RESIZE_STEP, 268 + RESIZE_JUMP]);
  });

  it('sends Home to the minimum and End to the maximum', async () => {
    const el = await mount();
    const seen = recordResizes(el);
    key(el, { key: 'Home' });
    key(el, { key: 'End' });
    expect(seen).toEqual([210, 430]);
  });

  it('mirrors the arrows on a trailing pane, so the keyboard agrees with the pointer', async () => {
    // On a right-hand pane the pointer widens by moving LEFT. Keeping "right
    // widens" here would make the two disagree about which way bigger is.
    const el = await mount({ edge: 'trailing' });
    const seen = recordResizes(el);
    key(el, { key: 'ArrowLeft' });
    key(el, { key: 'ArrowRight' });
    expect(seen).toEqual([268 + RESIZE_STEP, 268 - RESIZE_STEP]);
  });

  it('leaves Home and End absolute on a trailing pane — they name a bound, not a direction', async () => {
    const el = await mount({ edge: 'trailing' });
    const seen = recordResizes(el);
    key(el, { key: 'Home' });
    key(el, { key: 'End' });
    expect(seen).toEqual([210, 430]);
  });

  it('mirrors physical arrows in RTL while leaving Home and End absolute', async () => {
    const el = await mount();
    el.style.direction = 'rtl';
    const seen = recordResizes(el);
    key(el, { key: 'ArrowLeft' });
    key(el, { key: 'ArrowRight' });
    key(el, { key: 'Home' });
    key(el, { key: 'End' });
    expect(seen).toEqual([268 + RESIZE_STEP, 268 - RESIZE_STEP, 210, 430]);
  });

  it('reports nothing when it is already against the stop', async () => {
    // Raising the width it already has asks the host to persist a change
    // nobody made, and reports a resize that did not happen.
    const el = await mount({ value: 430 });
    const seen = recordResizes(el);
    key(el, { key: 'ArrowRight' });
    key(el, { key: 'End' });
    expect(seen).toEqual([]);
  });

  it('clamps a jump that would overshoot rather than reporting past the bound', async () => {
    const el = await mount({ value: 400 });
    const seen = recordResizes(el);
    key(el, { key: 'ArrowRight', shiftKey: true });
    expect(seen).toEqual([430]);
  });

  it('takes the keys it acts on and leaves every other key to the host', async () => {
    const el = await mount();
    // Home and End scroll the surface if this is not claimed.
    expect(key(el, { key: 'Home' }).defaultPrevented).toBe(true);
    expect(key(el, { key: 'ArrowRight' }).defaultPrevented).toBe(true);
    expect(key(el, { key: 'Tab' }).defaultPrevented).toBe(false);
    expect(key(el, { key: 'a' }).defaultPrevented).toBe(false);
  });

  it('keeps reporting one step at a time while the host holds the prop still', async () => {
    // A controlled host that rejects a width must not silence the next press:
    // the guard against a repeat is per-drag, not per-lifetime.
    const el = await mount();
    const seen = recordResizes(el);
    key(el, { key: 'ArrowRight' });
    key(el, { key: 'ArrowRight' });
    expect(seen).toEqual([284, 284]);
  });
});

describe('ResizeHandle pointer drag', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('resizes from where the drag STARTED, reading no sibling and no box', async () => {
    // Mounted entirely alone: no previousElementSibling, no nextElementSibling,
    // nothing with a layout at all. The implementation this replaces could not
    // have moved a pixel here.
    const el = await mount();
    const seen = recordResizes(el);
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 560 }));
    expect(seen).toEqual([328]);
  });

  it('runs the other way on a trailing pane', async () => {
    const el = await mount({ edge: 'trailing' });
    const seen = recordResizes(el);
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 440 }));
    expect(seen).toEqual([328]);
  });

  it('does not drift after being held against a bound', async () => {
    // The reason the arithmetic is absolute rather than incremental: travel
    // that was clamped away must not accumulate, or coming back off the stop
    // lands somewhere the pointer is not.
    const el = await mount();
    const seen = recordResizes(el);
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 100 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 520 }));
    expect(seen).toEqual([210, 288]);
  });

  it('reports a width only when it changes', async () => {
    const el = await mount();
    const seen = recordResizes(el);
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 520 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 520 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 100 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 90 }));
    expect(seen).toEqual([288, 210]);
  });

  it('ignores a move that never began as a drag on this handle', async () => {
    const el = await mount();
    const seen = recordResizes(el);
    seam(el)!.dispatchEvent(pointer('pointermove', { clientX: 900 }));
    expect(seen).toEqual([]);
  });

  it('ignores a secondary button — a right-click on the seam is a context menu', async () => {
    const el = await mount();
    const seen = recordResizes(el);
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500, button: 2 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 560 }));
    expect(seen).toEqual([]);
  });

  it('ignores a second pointer while one is already dragging', async () => {
    const el = await mount();
    const seen = recordResizes(el);
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500, pointerId: 1 }));
    control.dispatchEvent(pointer('pointerdown', { clientX: 900, pointerId: 7 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 560, pointerId: 7 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 560, pointerId: 1 }));
    expect(seen).toEqual([328]);
  });

  it('does not let another pointer end the active drag', async () => {
    const el = await mount();
    const seen = recordResizes(el);
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500, pointerId: 1 }));
    control.dispatchEvent(pointer('pointerup', { pointerId: 7 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 560, pointerId: 1 }));
    expect(seen).toEqual([328]);
  });

  it('cleans up an active drag when removed', async () => {
    const el = await mount();
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500 }));
    el.remove();
    expect(el.hasAttribute('data-dragging')).toBe(false);
    const seen = recordResizes(el);
    control.dispatchEvent(pointer('pointermove', { clientX: 560 }));
    expect(seen).toEqual([]);
  });

  it('stops resizing once the pointer is released', async () => {
    const el = await mount();
    const seen = recordResizes(el);
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500 }));
    control.dispatchEvent(pointer('pointerup', { clientX: 500 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 900 }));
    expect(seen).toEqual([]);
  });

  it('ends the drag when the pointer is cancelled, not only when it is released', async () => {
    const el = await mount();
    const seen = recordResizes(el);
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500 }));
    control.dispatchEvent(pointer('pointercancel', { clientX: 500 }));
    control.dispatchEvent(pointer('pointermove', { clientX: 900 }));
    expect(seen).toEqual([]);
  });

  it('marks itself while dragging, and unmarks itself after', async () => {
    const el = await mount();
    const control = seam(el)!;
    control.dispatchEvent(pointer('pointerdown', { clientX: 500 }));
    expect(el.hasAttribute('data-dragging')).toBe(true);
    control.dispatchEvent(pointer('pointerup', { clientX: 500 }));
    expect(el.hasAttribute('data-dragging')).toBe(false);
  });

  it('listens on its own shadow root and NOWHERE global', async () => {
    // The rule this proves: nothing here touches `document`. A move that never
    // reaches this element's own tree is not this element's drag, and a
    // document-level listener — the shape the desktop app grew three divergent
    // copies of — would have moved the pane from anywhere on the page.
    const el = await mount();
    const seen = recordResizes(el);
    seam(el)!.dispatchEvent(pointer('pointerdown', { clientX: 500 }));
    document.body.dispatchEvent(pointer('pointermove', { clientX: 900 }));
    expect(seen).toEqual([]);
    // ...and the same move on its own element still works, so the assertion
    // above is about WHERE the listener is, not that the drag is dead.
    seam(el)!.dispatchEvent(pointer('pointermove', { clientX: 560 }));
    expect(seen).toEqual([328]);
  });

  it('asks for the default width back on a double-click, without deciding what it is', async () => {
    const el = await mount();
    const seen: number[] = [];
    el.addEventListener('aui-resize-handle-reset', (event) => {
      seen.push((event as CustomEvent<{ value: number }>).detail.value);
    });
    seam(el)!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    expect(seen).toEqual([268]);
    // It reports and changes nothing: the width it renders is still the host's.
    expect(el.value).toBe(268);
  });

  it('never writes the value it reports — the host owns it', async () => {
    const el = await mount();
    key(el, { key: 'End' });
    seam(el)!.dispatchEvent(pointer('pointerdown', { clientX: 500 }));
    seam(el)!.dispatchEvent(pointer('pointermove', { clientX: 560 }));
    expect(el.value).toBe(268);
  });

  it('keeps keyboard focus when a controlled host accepts the reported value', async () => {
    const el = await mount();
    const control = seam(el)!;
    control.focus();
    el.addEventListener('aui-resize-handle-resized', (event) => {
      el.value = (event as CustomEvent<{ value: number }>).detail.value;
    });
    key(el, { key: 'ArrowRight' });
    await el.updateComplete;
    expect(seam(el)).toBe(control);
    expect(el.shadowRoot?.activeElement).toBe(control);
    expect(control.getAttribute('aria-valuenow')).toBe('284');
  });
});

describe('ResizeHandle accessibility', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is axe-clean in every designed state and on both edges', async () => {
    const failures: string[] = [];
    let checked = 0;
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const edge of RESIZE_EDGES) {
        const el = await mount({ state, edge });
        for (const violation of await axeViolations(el)) {
          failures.push(`[${state}/${edge}] ${violation}`);
        }
        el.remove();
        checked += 1;
      }
    }
    expect(checked).toBe(12);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('scopes its focus styling to :focus-visible, never :focus', async () => {
    // :focus paints the ring on a mouse click too, which on a seam a person
    // clicks constantly reads as a bug.
    const el = await mount();
    const css = [...(el.shadowRoot?.querySelectorAll('style') ?? [])]
      .map((node) => node.textContent ?? '')
      .join('\n');
    expect(css.trim(), 'no stylesheet was readable at all').not.toBe('');
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(/(^|[^-\w:]):focus(?![-\w(])/.test(rules)).toBe(false);
    expect(rules).toContain(':focus-visible');
  });

  it('requests one step either side of the controlled value from minus and plus', async () => {
    const el = await mount();
    const [minus, plus, ...extra] = el.shadowRoot?.querySelectorAll<HTMLButtonElement>(
      '.step-controls button',
    ) ?? [];
    expect(extra).toEqual([]);
    const widths = recordResizes(el);
    minus?.click();
    plus?.click();
    // Controlled: the host never applied the first request, so both start at 268.
    expect(widths).toEqual([268 - RESIZE_STEP, 268 + RESIZE_STEP]);
  });
});

describe('ResizeHandle entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ResizeHandleEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ResizeHandleEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('requires the two things a handle cannot invent: its width and its name', () => {
    expect(ResizeHandleEntry.props.shape['value']?.isOptional()).toBe(false);
    expect(ResizeHandleEntry.props.shape['label']?.isOptional()).toBe(false);
    expect(ResizeHandleEntry.props.shape['min']?.isOptional()).toBe(true);
    expect(ResizeHandleEntry.props.shape['max']?.isOptional()).toBe(true);
  });

  it('rejects non-finite numeric props at the catalog boundary', () => {
    for (const prop of ['value', 'min', 'max'] as const) {
      expect(
        ResizeHandleEntry.props.safeParse({
          value: 268,
          label: 'Resize the sidebar',
          state: 'ready',
          [prop]: Number.POSITIVE_INFINITY,
        }).success,
      ).toBe(false);
    }
  });

  it('projects nothing — a seam has no inside', () => {
    expect(ResizeHandleEntry.acceptsChildren).toBe(false);
  });

  it('emits exactly the parts it declares, and declares exactly what it emits', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const edge of RESIZE_EDGES) {
        const el = await mount({ state, edge });
        for (const part of emittedParts(el)) seen.add(part);
        el.remove();
      }
    }
    expect([...seen].sort()).toEqual([...ResizeHandleEntry.parts].sort());
  });

  it('draws the seam at rest, not only on hover', async () => {
    // REGRESSION, 2026-08-19. `.grip` was `background: transparent` until
    // :hover, so SplitShell rendered with NO boundary between its panes -- two
    // blocks of text floating in one box. The seam is structure and the accent
    // is control emphasis; hiding the first to avoid over-selling the second
    // removed the edge entirely, and on touch, where :hover never fires, it
    // removed the affordance too.
    const el = await mount();
    const css = [...(el.shadowRoot?.querySelectorAll('style') ?? [])]
      .map((node) => node.textContent ?? '')
      .join('\n');
    expect(css.trim(), 'no stylesheet was readable at all').not.toBe('');
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const grip = /\.grip\s*\{([^}]*)\}/.exec(rules)?.[1] ?? '';
    expect(grip, '.grip rule not found').not.toBe('');
    expect(grip, 'the resting seam must be painted').not.toMatch(
      /background:\s*transparent/,
    );
    expect(grip, 'the resting seam is a rule, so it uses the shared line token').toMatch(
      /background:\s*var\(--aui-line-subtle,/,
    );
    // And the accent still arrives on approach -- that half of the original
    // design was right and must not be lost to this fix.
    expect(rules).toMatch(/\.root:hover \.grip\s*\{[^}]*--aui-color-primary/);
  });

  it('shows the grip as a line silhouette while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-line')).not.toBeNull();
  });
});
