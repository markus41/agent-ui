import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import axe from 'axe-core';
import './tooltip.js';
import { Tooltip, TooltipEntry } from './tooltip.js';

const TEXT = 'Only people in this workspace can open it.';
const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function mount(props: Partial<Tooltip> = {}): Promise<Tooltip> {
  const el = document.createElement('aui-tooltip') as Tooltip;
  Object.assign(el, { text: TEXT, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function query(el: Tooltip, selector: string): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
}

/** Every `part` token emitted anywhere in the shadow root, as the guard reads it. */
function emittedParts(el: Tooltip): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

/**
 * A real key press: `composed` is what lets it cross the shadow boundary at
 * all, so a test asserting that stopPropagation kept it from the host would
 * otherwise pass while proving nothing.
 */
async function press(el: Tooltip, key: string): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  query(el, '.root')?.dispatchEvent(event);
  await el.updateComplete;
  return event;
}

async function pointer(el: Tooltip, type: 'mouseenter' | 'mouseleave'): Promise<void> {
  query(el, '.root')?.dispatchEvent(new MouseEvent(type));
  await el.updateComplete;
}

async function focusTrigger(el: Tooltip): Promise<HTMLElement> {
  const trigger = query(el, '[part="trigger"]');
  if (!trigger) throw new Error('Tooltip trigger was not rendered');
  trigger.focus();
  await el.updateComplete;
  return trigger;
}

describe('Tooltip element', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('puts the words in a role="tooltip" bubble', async () => {
    const el = await mount();
    const bubble = query(el, '[part="bubble"]');
    expect(bubble?.getAttribute('role')).toBe('tooltip');
    expect(bubble?.textContent?.trim()).toBe(TEXT);
  });

  it('describes the trigger with an IDREF that RESOLVES, which is why the trigger is in here', async () => {
    // An IDREF does not cross a shadow boundary: aria-describedby in the
    // host's light DOM naming an id in this shadow root resolves to NOTHING,
    // silently, and the description never reaches the accessibility tree. So
    // the attribute and the element it names have to be on the same side —
    // which is what puts the tab stop inside this component.
    const el = await mount();
    const describedBy = query(el, '[part="trigger"]')?.getAttribute('aria-describedby');
    expect(describedBy).toBe('tooltip-bubble');
    expect(query(el, `#${describedBy}`)).toBe(query(el, '[part="bubble"]'));
  });

  it('is reachable by KEYBOARD: the trigger is an ordinary tab stop', async () => {
    // A hint only a mouse can reach is a hint half the people using the
    // product never see — the single worst property of the bare `title`
    // attribute this component replaces.
    const el = await mount();
    expect(query(el, '[part="trigger"]')?.getAttribute('tabindex')).toBe('0');
  });

  it('never traps focus and never takes it: the bubble is not focusable at all', async () => {
    // A description a person has to step INTO is a dialog, not a tooltip.
    const el = await mount();
    expect(query(el, '[part="bubble"]')?.hasAttribute('tabindex')).toBe(false);
    expect(el.shadowRoot?.activeElement).toBeNull();
    expect(el.shadowRoot?.querySelectorAll('button')).toHaveLength(0);
  });

  it('falls back to its own words when nothing is projected, so the trigger always has a name', async () => {
    // The keyboard guard mounts every component with NO children and requires
    // an accessible name on everything focusable. A bare hit area would fail
    // it — and a person would be looking at an invisible trigger.
    const el = await mount();
    expect(query(el, '[part="trigger"]')?.textContent?.trim()).toBe(TEXT);
  });

  it('shows on hover AND on focus, through one rule rather than through JavaScript', async () => {
    // Asserted against the component's own declared stylesheet, not against
    // computed visibility: happy-dom evaluates neither :hover nor
    // :focus-within, and a component-level `shown` flag is exactly what this
    // component does NOT have. Read from `styles` rather than from a mounted
    // <style> element because Lit adopts a constructed stylesheet where the
    // platform supports one, and there is then no <style> node to read.
    //
    // The last assertion is the keyboard guard's own regex: :focus would paint
    // a ring on a mouse press over the very words being explained.
    // Read the stylesheet from DISK, not from `Tooltip.styles`. Under vitest a
    // `?inline` CSS import resolves to an empty string, so `String(styles)` is
    // '' and every assertion below fails for a reason that has nothing to do
    // with the CSS — which genuinely carries both rules. The source file is
    // also the more honest subject: this test is about what the stylesheet
    // DECLARES, and reading it directly cannot be confused by bundler config.
    const css = readFileSync(join(import.meta.dirname, 'tooltip.css'), 'utf8');
    expect(css.trim(), 'tooltip.css was unreadable').not.toBe('');
    expect(css).toMatch(/\.root:hover \.bubble/);
    expect(css).toMatch(/\.root:focus-within \.bubble/);
    // Strip comments before the bare-:focus check: this very file's CSS
    // explains ":focus-visible, never :focus", and matching prose as if it
    // were a rule is the false positive that hit the keyboard guard today.
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/(^|[^-\w:]):focus(?![-\w(])/);
  });

  it('dismisses a pointer-opened bubble from document-level Escape without moving focus', async () => {
    // The APG's dismissal requirement. The bubble is hidden by `visibility`,
    // never removed: aria-describedby names it either way, and the accessible
    // description is computed from a directly-referenced node even while it is
    // hidden — so a screen reader still hears the hint.
    const el = await mount();
    const elsewhere = document.createElement('button');
    document.body.prepend(elsewhere);
    elsewhere.focus();
    await pointer(el, 'mouseenter');
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(false);

    const escape = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    elsewhere.dispatchEvent(escape);
    await el.updateComplete;
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(true);
    expect(query(el, '[part="bubble"]')).not.toBeNull();
    expect(query(el, '[part="trigger"]')?.getAttribute('aria-describedby')).toBe('tooltip-bubble');
    expect(document.activeElement).toBe(elsewhere);
    expect(escape.defaultPrevented).toBe(false);

    await pointer(el, 'mouseleave');
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(false);

    await pointer(el, 'mouseenter');
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(false);
  });

  it('dismisses a focus-opened bubble and leaves focus on its trigger', async () => {
    const el = await mount();
    const trigger = await focusTrigger(el);
    await press(el, 'Escape');
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(true);
    expect(el.shadowRoot?.activeElement).toBe(trigger);

    trigger.blur();
    await el.updateComplete;
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(false);
  });

  it('keeps dismissal in force until BOTH hover and focus have ended', async () => {
    const el = await mount();
    const trigger = await focusTrigger(el);
    await pointer(el, 'mouseenter');
    await press(el, 'Escape');

    await pointer(el, 'mouseleave');
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(true);

    trigger.blur();
    await el.updateComplete;
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(false);
  });

  it('adds and removes one Escape listener idempotently, only while visible', async () => {
    const el = await mount();
    const add = vi.spyOn(el.ownerDocument, 'addEventListener');
    const remove = vi.spyOn(el.ownerDocument, 'removeEventListener');

    await pointer(el, 'mouseenter');
    await pointer(el, 'mouseenter');
    expect(add.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);

    await press(el, 'Escape');
    await pointer(el, 'mouseleave');
    expect(remove.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
  });

  it('removes the document listener on disconnect and works after reconnect', async () => {
    const el = await mount();
    await pointer(el, 'mouseenter');

    el.remove();
    const escaped: string[] = [];
    const reachedWindow = (): void => {
      escaped.push('escaped');
    };
    window.addEventListener('keydown', reachedWindow);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    window.removeEventListener('keydown', reachedWindow);
    expect(escaped).toEqual(['escaped']);

    document.body.append(el);
    await el.updateComplete;
    await pointer(el, 'mouseenter');
    await press(el, 'Escape');
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(true);
  });

  it('swallows Escape only while there is something to hide', async () => {
    // A tooltip inside a dialog must not eat the key that closes the dialog
    // just because the pointer happened to be resting on a hint.
    const el = await mount();
    const outer: string[] = [];
    el.addEventListener('keydown', () => outer.push('reached the host'));

    await pointer(el, 'mouseenter');
    await press(el, 'Escape');
    expect(outer).toEqual([]);

    await press(el, 'Escape');
    expect(outer).toEqual(['reached the host']);
  });

  it('leaves every other key alone', async () => {
    const el = await mount();
    const outer: string[] = [];
    el.addEventListener('keydown', () => outer.push('reached the host'));
    await pointer(el, 'mouseenter');
    await press(el, 'Enter');
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(false);
    expect(outer).toEqual(['reached the host']);
  });

  it('resolves a wordless hint to the error state rather than an empty bubble', async () => {
    // An empty role="tooltip" is an axe violation (aria-tooltip-name) and a
    // blank card to everyone else. Model-generated props will send one.
    const el = await mount({ text: '   ' });
    expect(query(el, '[part="bubble"]')).toBeNull();
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
    // U-018: the block carries no role; the assertive channel is the announcer.
    expect(query(el, '.state')?.hasAttribute('role')).toBe(false);
    expect(query(el, '.surface-live-alert')?.getAttribute('role')).toBe('alert');
    expect(query(el, '.surface-live-region')?.textContent).toBe('');
  });

  it('reflects placement, and the declared default too', async () => {
    expect((await mount({ placement: 'end' })).getAttribute('placement')).toBe('end');
    expect((await mount()).getAttribute('placement')).toBe('top');
  });

  it('coerces an unrecognised placement rather than leaving the bubble unplaced', async () => {
    // Three of the four sides are drawn only by :host([placement='...']) rules,
    // so an unknown value would leave the bubble wherever the base rule put it
    // while the attribute claimed something else.
    const el = await mount({ placement: 'above' as Tooltip['placement'] });
    expect(el.placement).toBe('top');
    expect(el.getAttribute('placement')).toBe('top');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'shown' as Tooltip['state'] });
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the hint when it is not ready', async () => {
    const el = await mount({ state: 'loading' });
    expect(query(el, '[part="trigger"]')).toBeNull();
    expect(query(el, '.state')?.textContent?.trim()).not.toBe('');
  });

  it('draws a single line for the one sentence of text it will hold, while loading', async () => {
    const el = await mount({ state: 'loading' });
    const lines = el.shadowRoot?.querySelectorAll('.sk-line');
    expect(lines?.length).toBe(1);
    expect(el.shadowRoot?.querySelector('.sk-block')).toBeNull();
  });

  it('shows the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(query(el, '.state-dots')).not.toBeNull();
  });

  it('marks the state stale while offline', async () => {
    const el = await mount({ state: 'offline' });
    expect(query(el, '.state-stale')?.hasAttribute('hidden')).toBe(false);
  });

  it('uses its owner document for a balanced global Escape lifecycle', () => {
    const source = readFileSync(join(import.meta.dirname, 'tooltip.ts'), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).toMatch(/ownerDocument\.addEventListener\('keydown'/);
    expect(code).toMatch(/ownerDocument\.removeEventListener\('keydown'/);
    expect(code).not.toMatch(/\bdocument\s*\./);
  });

  it('is axe-clean after Escape dismissal', async () => {
    const el = await mount();
    await pointer(el, 'mouseenter');
    await press(el, 'Escape');
    const results = await axe.run(el, {
      rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
    });
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
});

describe('Tooltip entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(TooltipEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(TooltipEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', async () => {
    // Both directions: `root`, `trigger` and `bubble` render only when ready,
    // and `state` only when it is not. A declared part that is never emitted
    // is a consumer's selector silently matching nothing.
    const emitted = new Set<string>();
    for (const props of [{}, { state: 'offline' as const }]) {
      for (const part of emittedParts(await mount(props))) emitted.add(part);
    }
    expect([...emitted].sort()).toEqual([...TooltipEntry.parts].sort());
  });

  it('projects children — the trigger content is the host"s', () => {
    expect(TooltipEntry.acceptsChildren).toBe(true);
  });

  it('emits nothing: a hint explains, it never asks', () => {
    expect(Object.keys(TooltipEntry.events)).toEqual([]);
  });

  it('ships no approval vocabulary in its default or example copy', () => {
    // consent-boundary.test.ts pins the allowlist to ToolCallCard alone. A
    // tooltip that shipped approval words would be describing a decision it
    // cannot carry — the description is hidden most of the time.
    const words = ['approve', 'decline', 'deny', 'reject', 'confirm', 'allow', 'consent'];
    const shipped = [
      TooltipEntry.description,
      String(TooltipEntry.preview?.props.text ?? ''),
      ...Object.values(TooltipEntry.states).map(
        (copy) => `${copy.title} ${copy.detail ?? ''} ${copy.action ?? ''}`,
      ),
    ]
      .join(' ')
      .toLowerCase();
    expect(words.filter((word) => shipped.includes(word))).toEqual([]);
  });
});
