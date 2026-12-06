import { describe, it, expect, beforeEach } from 'vitest';
import type { CSSResult } from 'lit';
import './action-card.js';
import { ActionCard, ActionCardEntry, ACTION_PHASES } from './action-card.js';
import { setLocaleContext } from '../../localization.js';

const SHEET = (ActionCard.styles as CSSResult[]).at(-1)!.cssText;

async function mount(props: Partial<ActionCard> = {}): Promise<ActionCard> {
  const el = document.createElement('aui-action-card') as ActionCard;
  Object.assign(el, props);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: ActionCard, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('ActionCard element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows the summary and reflects the phase for the stylesheet', async () => {
    const el = await mount({ summary: 'Rename 14 files', phase: 'offered' });
    expect(text(el, '.summary')).toBe('Rename 14 files');
    expect(el.shadowRoot?.querySelector('.card')?.getAttribute('data-phase')).toBe('offered');
  });

  it.each(ACTION_PHASES)('gives the %s phase a status line in plain language', async (phase) => {
    const el = await mount({ summary: 'x', phase });
    expect(text(el, '.status')).not.toBe('');
  });

  it('prefers the given status copy over the phase status', async () => {
    const el = await mount({ summary: 'x', phase: 'working', statusCopy: 'Halfway through' });
    expect(text(el, '.status')).toBe('Halfway through');
  });

  it('falls back to phase copy for blank or unbounded status text', async () => {
    const el = await mount({ summary: 'x', phase: 'working', statusCopy: '   ' });
    expect(text(el, '.status')).toBe('Working on it');
    el.statusCopy = 'x'.repeat(161);
    await el.updateComplete;
    expect(text(el, '.status')).toBe('Working on it');
  });

  it('localizes only the built-in phase status and preserves supplied copy', async () => {
    const el = await mount({ summary: 'x', phase: 'offered' });
    setLocaleContext(el, {
      messages: ({ id, defaultMessage }) => id === 'actionCard.phase.offered' ? 'Esperando tu decisión' : defaultMessage,
    });
    await el.updateComplete;
    expect(text(el, '.status')).toBe('Esperando tu decisión');

    el.statusCopy = 'Host wording';
    await el.updateComplete;
    expect(text(el, '.status')).toBe('Host wording');
  });

  it('coerces an unrecognised phase to offered rather than rendering nothing', async () => {
    const el = await mount({ summary: 'x', phase: 'Offered' as ActionCard['phase'] });
    expect(el.shadowRoot?.querySelector('.card')?.getAttribute('data-phase')).toBe('offered');
    expect(text(el, '.status')).not.toBe('');
  });

  it('reflects an explicit tone and drops an unrecognised one', async () => {
    const good = await mount({ summary: 'x', tone: 'destructive' });
    expect(good.shadowRoot?.querySelector('.card')?.getAttribute('data-tone')).toBe('destructive');
    const bad = await mount({ summary: 'x', tone: 'loud' as ActionCard['tone'] });
    expect(bad.shadowRoot?.querySelector('.card')?.hasAttribute('data-tone')).toBe(false);
  });

  it('projects the body through the default slot and controls through the actions slot', async () => {
    const el = await mount({ summary: 'x' });
    expect(el.shadowRoot?.querySelector('.body slot:not([name])')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.actions slot[name="actions"]')).not.toBeNull();
  });

  it('owns NO confirm control and NO confirm event — the safety controls are projected', async () => {
    // The installer's convention: a blocked custom element must never take a
    // confirm button down with it. The card is chrome only — if either
    // assertion here starts failing, the safety boundary moved.
    const el = await mount({ summary: 'x', phase: 'offered' });
    expect(el.shadowRoot?.querySelector('button')).toBeNull();
    expect(Object.keys(ActionCardEntry.events)).toEqual([]);
  });

  it('exposes decision controls only while the action is offered', async () => {
    const el = await mount({ summary: 'x', phase: 'offered' });
    const actions = el.shadowRoot?.querySelector('.actions');
    expect(actions?.hasAttribute('hidden')).toBe(false);

    for (const phase of ['working', 'succeeded', 'failed', 'declined'] as const) {
      el.phase = phase;
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('.actions')).toBe(actions);
      expect(actions?.hasAttribute('hidden'), phase).toBe(true);
    }
  });

  it('rejects blank or unbounded summaries instead of mounting an unnamed action', async () => {
    for (const summary of ['   ', 'x'.repeat(321)]) {
      const el = await mount({ summary });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      expect(el.shadowRoot?.querySelector('.header')?.hasAttribute('hidden')).toBe(true);
      expect(text(el, '.summary')).toBe('');
    }
  });

  it('keeps one atomic status region and names the action group from its summary', async () => {
    const el = await mount({ summary: 'Rename files', phase: 'offered' });
    const card = el.shadowRoot?.querySelector('.card');
    const region = el.shadowRoot?.querySelector('.status');
    expect(card?.getAttribute('role')).toBe('group');
    expect(card?.getAttribute('aria-labelledby')).toBe('action-card-summary');
    expect(card?.getAttribute('aria-describedby')).toBe('action-card-status');
    expect(region?.getAttribute('role')).toBe('status');
    expect(region?.getAttribute('aria-atomic')).toBe('true');

    el.phase = 'working';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.status')).toBe(region);
    expect(text(el, '.status')).toBe('Working on it');
  });

  it('lets host-authored text establish its own bidi direction', async () => {
    const el = await mount({ summary: 'إعادة تسمية الملفات', statusCopy: 'بانتظار الموافقة' });
    expect(el.shadowRoot?.querySelector('.summary')?.getAttribute('dir')).toBe('auto');
    expect(el.shadowRoot?.querySelector('.status')?.getAttribute('dir')).toBe('auto');
  });

  it('hides the chrome and announces the designed state when not ready', async () => {
    const el = await mount({ summary: 'x', state: 'offline' });
    expect(el.shadowRoot?.querySelector('.header')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
    expect(text(el, '.state-title')).not.toBe('');
  });
});

describe('ActionCard entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ActionCardEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ActionCardEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('accepts projected children', () => {
    expect(ActionCardEntry.acceptsChildren).toBe(true);
  });

  it('rejects unbounded summary and status payloads', () => {
    const base = { phase: 'offered', summary: 'Rename files', state: 'ready' };
    expect(ActionCardEntry.props.safeParse({ ...base, summary: 'x'.repeat(321) }).success).toBe(false);
    expect(ActionCardEntry.props.safeParse({ ...base, statusCopy: 'x'.repeat(161) }).success).toBe(false);
  });

  it('preserves projected focus and phase indicators in forced colors', () => {
    expect(SHEET).toContain('.actions ::slotted(:focus-visible)');
    expect(SHEET).toContain('@media (forced-colors: active)');
  });
});


describe('ActionCard state design', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the whole card while loading: summary row, body, controls', async () => {
    const el = await mount({ summary: 'Rename 14 files', state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-row')).toHaveLength(2);
    expect(skeleton?.querySelector('.sk-block')).not.toBeNull();
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the chrome as an unreachable spacer while loading, so the box is the chrome\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the chrome stays in flow so the card does not reflow the
    // moment it starts loading, and is `inert` and `aria-hidden` because a
    // consent gate never shows half of itself (see the class doc).
    const el = await mount({ summary: 'Rename 14 files', state: 'loading' });
    const spacer = el.shadowRoot?.querySelector('.header')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(el.shadowRoot?.querySelector('.header')?.hasAttribute('hidden')).toBe(false);
  });

  it('draws the live indicator while streaming and keeps the gate closed', async () => {
    const el = await mount({ summary: 'Rename 14 files', state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state .state-dots')).not.toBeNull();
    // A consent gate never shows half of itself: the reserved-size contract
    // keeps the chrome in flow only to hold the card's box, and it stays
    // `inert` and `aria-hidden` — invisible and unreachable — exactly as it
    // is while loading, not merely disabled.
    const spacer = el.shadowRoot?.querySelector('.header')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });

  it('marks the offline state stale and keeps the controls away', async () => {
    const el = await mount({ summary: 'Rename 14 files', state: 'offline' });
    expect(el.shadowRoot?.querySelector('.state .state-stale:not([hidden])')).not.toBeNull();
    expect(el.shadowRoot?.querySelector<HTMLElement>('.actions')?.hidden).toBe(true);
  });

  it.each(['empty', 'error'])('gives the %s state its own glyph', async (state) => {
    const el = await mount({ summary: 'Rename 14 files', state: state as ActionCard['state'] });
    expect(el.shadowRoot?.querySelector('.state [part~="state-glyph"]')).not.toBeNull();
  });
});
