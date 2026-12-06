// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom, for the same reason separator.test.ts
 * uses it: happy-dom supports adoptedStyleSheets, so Lit never emits a <style>
 * element into the shadow root and the stylesheet assertions below would read
 * an empty string and pass while checking nothing.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import axe from 'axe-core';
import './split-shell.js';
import { SplitShellEntry, DEFAULT_COLLAPSED_WIDTH, type SplitShell } from './split-shell.js';
import { RESIZE_EDGES, RESIZE_STEP, type ResizeHandle } from '../resize-handle/resize-handle.js';

/** See progress.test.ts for why these two rules are disabled by name. */
const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function axeViolations(el: Element): Promise<string[]> {
  const results = await axe.run(el, {
    rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

async function mount(props: Partial<SplitShell> = {}, light = ''): Promise<SplitShell> {
  const el = document.createElement('aui-split-shell') as SplitShell;
  Object.assign(el, {
    primaryWidth: 268,
    min: 210,
    max: 430,
    handleLabel: 'Resize the sidebar',
    ...props,
  });
  if (light) el.innerHTML = light;
  document.body.append(el);
  await el.updateComplete;
  const handle = seamElement(el);
  if (handle) await handle.updateComplete;
  return el;
}

function root(el: SplitShell): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>('.root') ?? null;
}

function columns(el: SplitShell): string {
  return root(el)?.getAttribute('style') ?? '';
}

function seamElement(el: SplitShell): ResizeHandle | null {
  return el.shadowRoot?.querySelector<ResizeHandle>('aui-resize-handle') ?? null;
}

/** The separator inside the seam's own shadow root — where a real gesture lands. */
function separator(el: SplitShell): HTMLElement | null {
  return seamElement(el)?.shadowRoot?.querySelector<HTMLElement>('[role="separator"]') ?? null;
}

/** See resize-handle.test.ts for why a MouseEvent stands in for a PointerEvent. */
function pointer(type: string, clientX = 0, pointerId = 1, button = 0): Event {
  const event = new MouseEvent(type, {
    bubbles: true,
    composed: true,
    cancelable: true,
    clientX,
    button,
  });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  return event;
}

function press(el: SplitShell, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    composed: true,
    cancelable: true,
    key,
  });
  separator(el)?.dispatchEvent(event);
  return event;
}

/** Widths reported by the SHELL, in order. */
function recordResizes(el: SplitShell): number[] {
  const seen: number[] = [];
  el.addEventListener('aui-split-shell-resized', (event) => {
    seen.push((event as CustomEvent<{ width: number }>).detail.width);
  });
  return seen;
}

function recordCollapses(el: SplitShell): boolean[] {
  const seen: boolean[] = [];
  el.addEventListener('aui-split-shell-collapsed-changed', (event) => {
    seen.push((event as CustomEvent<{ collapsed: boolean }>).detail.collapsed);
  });
  return seen;
}

function emittedParts(el: SplitShell): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

describe('SplitShell layout', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('projects two named regions, so neither pane is "whatever was passed"', async () => {
    const el = await mount({}, '<p slot="primary">Trails</p><p slot="secondary">Conversation</p>');
    const names = [...(el.shadowRoot?.querySelectorAll('slot') ?? [])].map((slot) =>
      slot.getAttribute('name'),
    );
    expect(names).toEqual(['primary', 'secondary']);
    expect(el.shadowRoot?.querySelector('slot:not([name])')).toBeNull();
  });

  it('KEEPS ONE DOM ORDER and places the panes by grid column instead', async () => {
    // The whole reason this component exists. The implementation it replaces
    // resized the handle's previousElementSibling or nextElementSibling, so the
    // order of three lines of markup decided which pane grew and anything
    // inserted between them broke the drag silently. Here the tree is
    // identical on both edges, and only the placement changes.
    const order = (el: SplitShell): string[] =>
      [...(root(el)?.children ?? [])].map((child) => child.getAttribute('part') ?? '');

    const leading = await mount({ handleEdge: 'leading' });
    const trailing = await mount({ handleEdge: 'trailing' });
    expect(order(leading)).toEqual(['primary', 'handle', 'secondary']);
    expect(order(trailing)).toEqual(order(leading));
    expect(leading.getAttribute('data-edge')).toBe('leading');
    expect(trailing.getAttribute('data-edge')).toBe('trailing');
  });

  it('states the track list itself rather than leaving the width to a sibling', async () => {
    const leading = await mount({ handleEdge: 'leading' });
    expect(columns(leading)).toContain('grid-template-columns: 268px auto minmax(0, 1fr)');

    const trailing = await mount({ handleEdge: 'trailing' });
    expect(columns(trailing)).toContain('grid-template-columns: minmax(0, 1fr) auto 268px');
  });

  it('paints the CLAMPED width when the host hands it one out of range', async () => {
    // One clamp: the same clampSize the drag and the keyboard use. A second
    // implementation here is how a bound comes to hold in the gesture and not
    // in the layout.
    const el = await mount({ primaryWidth: 900 });
    expect(columns(el)).toContain('430px');
    expect(separator(el)?.getAttribute('aria-valuenow')).toBe('430');
  });

  it('hands the seam the bounds and the name it was given', async () => {
    const el = await mount({ handleEdge: 'trailing' });
    const control = separator(el)!;
    expect(control.getAttribute('aria-label')).toBe('Resize the sidebar');
    expect(control.getAttribute('aria-valuemin')).toBe('210');
    expect(control.getAttribute('aria-valuemax')).toBe('430');
    expect(seamElement(el)?.edge).toBe('trailing');
  });

  it.each([
    ['no width for the primary pane', { primaryWidth: Number.NaN }],
    ['a non-finite minimum', { min: Number.NEGATIVE_INFINITY }],
    ['a negative minimum', { min: -1 }],
    ['bounds that describe no range', { min: 430, max: 210 }],
    ['a negative collapsed width', { collapsed: true, collapsedWidth: -1 }],
    ['an unnamed handle', { handleLabel: '   ' }],
  ])('renders the error state, not an empty frame, given %s', async (_case, props) => {
    const el = await mount(props as Partial<SplitShell>);
    expect(root(el)).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('coerces an unrecognised handle edge to leading rather than placing nothing', async () => {
    const el = await mount({ handleEdge: 'diagonal' as SplitShell['handleEdge'] });
    expect(el.handleEdge).toBe('leading');
    expect(columns(el)).toContain('268px auto');
  });
});

describe('SplitShell resizing', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('re-states the seam\'s width as its own, and stops the inner event', async () => {
    // A host binding one element must not receive the same gesture twice under
    // two names.
    const el = await mount();
    const shellWidths = recordResizes(el);
    const innerEvents: number[] = [];
    document.body.addEventListener('aui-resize-handle-resized', (event) => {
      innerEvents.push((event as CustomEvent<{ value: number }>).detail.value);
    });

    press(el, 'ArrowRight');
    expect(shellWidths).toEqual([268 + RESIZE_STEP]);
    expect(innerEvents).toEqual([]);
  });

  it('validates and clamps the inner proposal before it leaves the shell', async () => {
    const el = await mount();
    const shellWidths = recordResizes(el);
    const seam = seamElement(el)!;

    for (const value of [null, '320', Number.NaN]) {
      seam.dispatchEvent(
        new CustomEvent('aui-resize-handle-resized', {
          detail: { value },
          bubbles: true,
          composed: true,
        }),
      );
    }
    seam.dispatchEvent(
      new CustomEvent('aui-resize-handle-resized', {
        detail: { value: 900 },
        bubbles: true,
        composed: true,
      }),
    );

    expect(shellWidths).toEqual([430]);
  });

  it('lets a double-click reset through — it has nothing to add to it', async () => {
    // Swallowing an event this component does not re-state would make the
    // gesture a dead affordance rather than a clean contract.
    const el = await mount();
    const seen: number[] = [];
    document.body.addEventListener('aui-resize-handle-reset', (event) => {
      seen.push((event as CustomEvent<{ value: number }>).detail.value);
    });
    separator(el)!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    expect(seen).toEqual([268]);
  });

  it('follows the pointer while a drag is live, without writing the host\'s prop', async () => {
    const el = await mount();
    const control = separator(el)!;
    control.dispatchEvent(pointer('pointerdown', 500));
    control.dispatchEvent(pointer('pointermove', 560));
    await el.updateComplete;

    expect(columns(el)).toContain('328px');
    expect(el.primaryWidth).toBe(268);
  });

  it('drops the preview on release, so a host that refused the width wins', async () => {
    // The failure this closes: a shell that kept the dragged width would keep
    // showing a layout a failed save never stored.
    const el = await mount();
    const control = separator(el)!;
    control.dispatchEvent(pointer('pointerdown', 500));
    control.dispatchEvent(pointer('pointermove', 560));
    await el.updateComplete;
    control.dispatchEvent(pointer('pointerup', 560));
    await el.updateComplete;

    expect(columns(el)).toContain('268px');
  });

  it('keeps a drag scoped to its pointer and drops it when capture is lost', async () => {
    const el = await mount();
    const control = separator(el)!;
    control.dispatchEvent(pointer('pointerdown', 500, 7));
    control.dispatchEvent(pointer('pointermove', 560, 7));
    await el.updateComplete;
    expect(columns(el)).toContain('328px');

    control.dispatchEvent(pointer('pointerup', 560, 8));
    await el.updateComplete;
    expect(columns(el)).toContain('328px');

    control.dispatchEvent(pointer('lostpointercapture', 560, 7));
    await el.updateComplete;
    expect(columns(el)).toContain('268px');
  });

  it('does not turn a secondary-button press into a live preview', async () => {
    const el = await mount();
    const control = separator(el)!;
    control.dispatchEvent(pointer('pointerdown', 500, 1, 2));
    seamElement(el)!.dispatchEvent(
      new CustomEvent('aui-resize-handle-resized', {
        detail: { value: 320 },
        bubbles: true,
        composed: true,
      }),
    );
    await el.updateComplete;
    expect(columns(el)).toContain('268px');
  });

  it('expires a live proposal when disconnected', async () => {
    const el = await mount();
    const control = separator(el)!;
    control.dispatchEvent(pointer('pointerdown', 500));
    control.dispatchEvent(pointer('pointermove', 560));
    await el.updateComplete;
    expect(columns(el)).toContain('328px');

    el.remove();
    document.body.append(el);
    await el.updateComplete;
    expect(columns(el)).toContain('268px');
  });

  it('drops the preview the moment the host answers, even mid-drag', async () => {
    const el = await mount();
    const control = separator(el)!;
    control.dispatchEvent(pointer('pointerdown', 500));
    control.dispatchEvent(pointer('pointermove', 560));
    await el.updateComplete;

    el.primaryWidth = 300;
    await el.updateComplete;
    expect(columns(el)).toContain('300px');
  });

  it('takes no preview from a keyboard step — one discrete change is the host\'s to make', async () => {
    const el = await mount();
    const widths = recordResizes(el);
    press(el, 'ArrowRight');
    await el.updateComplete;

    expect(widths).toEqual([284]);
    expect(columns(el)).toContain('268px');
  });
});

describe('SplitShell collapsing', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('asks to collapse on Enter over the seam, and changes nothing itself', async () => {
    const el = await mount();
    const seen = recordCollapses(el);
    const event = press(el, 'Enter');
    expect(seen).toEqual([true]);
    expect(event.defaultPrevented).toBe(true);
    expect(el.collapsed).toBe(false);
  });

  it('does NOT collapse on Enter from inside a pane', async () => {
    // A keydown from slotted content composes out and bubbles through this
    // element's root exactly like the seam's own does. A root-level listener
    // would collapse the sidebar every time somebody pressed Enter on a button
    // inside it.
    const el = await mount({}, '<button slot="primary" id="inside">New trail</button>');
    const seen = recordCollapses(el);
    el.querySelector('#inside')!.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, key: 'Enter' }),
    );
    expect(seen).toEqual([]);
  });

  it('shows a fixed rail with no separator to drag once collapsed', async () => {
    const el = await mount({ collapsed: true, collapsedWidth: DEFAULT_COLLAPSED_WIDTH });
    expect(columns(el)).toContain('68px auto minmax(0, 1fr)');
    expect(seamElement(el)).toBeNull();
    expect(el.shadowRoot?.querySelector('[role="separator"]')).toBeNull();
  });

  it('keeps the rail at its own width, ignoring the drag bounds entirely', async () => {
    // 68 is below min. A rail clamped into the resize range would not be a rail.
    const el = await mount({ collapsed: true, collapsedWidth: 68, min: 210, max: 430 });
    expect(columns(el)).toContain('68px');
  });

  it('offers the way back out, named, and reports it as a request', async () => {
    const el = await mount({ collapsed: true });
    const seen = recordCollapses(el);
    const expand = el.shadowRoot?.querySelector<HTMLButtonElement>('button.expand');
    expect(expand?.getAttribute('aria-label')).toBe('Expand the panel');
    expand?.click();
    expect(seen).toEqual([false]);
    expect(el.collapsed).toBe(true);
  });

  it('carries focus between the controlled separator and expand button', async () => {
    const el = await mount();
    separator(el)?.focus();
    expect(el.shadowRoot?.activeElement).toBe(seamElement(el));

    el.collapsed = true;
    await el.updateComplete;
    const expand = el.shadowRoot?.querySelector<HTMLButtonElement>('button.expand');
    expect(el.shadowRoot?.activeElement).toBe(expand);

    el.collapsed = false;
    await el.updateComplete;
    await seamElement(el)?.updateComplete;
    expect(seamElement(el)?.shadowRoot?.activeElement).toBe(separator(el));
  });
});

describe('SplitShell accessibility', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is axe-clean in every designed state, on both edges, collapsed and not', async () => {
    const failures: string[] = [];
    let checked = 0;
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const handleEdge of RESIZE_EDGES) {
        for (const collapsed of [false, true]) {
          const el = await mount({ state, handleEdge, collapsed });
          for (const violation of await axeViolations(el)) {
            failures.push(`[${state}/${handleEdge}/${collapsed ? 'rail' : 'split'}] ${violation}`);
          }
          el.remove();
          checked += 1;
        }
      }
    }
    expect(checked).toBe(24);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('scopes its focus styling to :focus-visible, never :focus', async () => {
    const el = await mount({ collapsed: true });
    const css = [...(el.shadowRoot?.querySelectorAll('style') ?? [])]
      .map((node) => node.textContent ?? '')
      .join('\n');
    expect(css.trim(), 'no stylesheet was readable at all').not.toBe('');
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(/(^|[^-\w:]):focus(?![-\w(])/.test(rules)).toBe(false);
    expect(rules).toContain(':focus-visible');
  });
});

describe('SplitShell entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(SplitShellEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(SplitShellEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('requires only the width a shell cannot invent', () => {
    expect(SplitShellEntry.props.shape['primaryWidth']?.isOptional()).toBe(false);
    for (const optional of ['min', 'max', 'collapsed', 'collapsedWidth', 'handleEdge', 'handleLabel']) {
      expect(SplitShellEntry.props.shape[optional]?.isOptional(), optional).toBe(true);
    }
  });

  it('takes children, because both panes are the host\'s content', () => {
    expect(SplitShellEntry.acceptsChildren).toBe(true);
  });

  it('emits exactly the parts it declares, and declares exactly what it emits', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const handleEdge of RESIZE_EDGES) {
        for (const collapsed of [false, true]) {
          const el = await mount({ state, handleEdge, collapsed });
          for (const part of emittedParts(el)) seen.add(part);
          el.remove();
        }
      }
    }
    expect([...seen].sort()).toEqual([...SplitShellEntry.parts].sort());
  });

  it('shows the two panes, side by side, as a block silhouette while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skBlocks = el.shadowRoot?.querySelectorAll('.state-skeleton .sk-row .sk-block');
    expect(skBlocks?.length).toBe(2);
  });

  it('keeps both panes on screen while streaming, with the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(root(el)).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps both panes on screen while offline, marked stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(root(el)).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state[data-kind="offline"]')).not.toBeNull();
  });

  it('keeps the layout under the notice while arriving, so the box is the shell\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): an unreachable spacer while loading, readable while streaming.
    const loading = await mount({ state: 'loading' });
    const spacer = root(loading)?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved .root')).not.toBeNull();
    expect(streaming.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
  });

  it('drops a resize and a collapse request while streaming — the seam is not settled yet', async () => {
    const el = await mount({ state: 'streaming' });
    const resizes = recordResizes(el);
    const collapses = recordCollapses(el);
    seamElement(el)?.dispatchEvent(
      new CustomEvent('aui-resize-handle-resized', {
        detail: { value: 300 },
        bubbles: true,
        composed: true,
      }),
    );
    press(el, 'Enter');
    expect(resizes).toEqual([]);
    expect(collapses).toEqual([]);
  });

  it('marks the collapsed expand button busy while streaming, since its press is dropped', async () => {
    const streaming = await mount({ state: 'streaming', collapsed: true });
    const expand = streaming.shadowRoot?.querySelector<HTMLButtonElement>('button.expand');
    expect(expand?.getAttribute('aria-busy')).toBe('true');
    const ready = await mount({ state: 'ready', collapsed: true });
    expect(
      ready.shadowRoot?.querySelector<HTMLButtonElement>('button.expand')?.hasAttribute('aria-busy'),
    ).toBe(false);
  });
});
