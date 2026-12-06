import { describe, it, expect, beforeEach } from 'vitest';
import axe from 'axe-core';
import './status-pill.js';
import { StatusPillEntry, PILL_TONES, type StatusPill, type PillTone } from './status-pill.js';

async function mount(props: Partial<StatusPill> = {}): Promise<StatusPill> {
  const el = document.createElement('aui-status-pill') as StatusPill;
  Object.assign(el, { label: 'Needs attention', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: StatusPill, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('StatusPill element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('always says the status in words', async () => {
    for (const tone of PILL_TONES) {
      const el = await mount({ tone, label: 'Needs attention' });
      expect(text(el, '.label')).toBe('Needs attention');
    }
  });

  it('gives every tone a different glyph, so colour is never the only signal', async () => {
    const marks = new Map<PillTone, string>();
    for (const tone of PILL_TONES) {
      marks.set(tone, text(await mount({ tone }), '.mark'));
    }
    expect([...marks.values()].every((mark) => mark !== '')).toBe(true);
    expect(new Set(marks.values()).size).toBe(PILL_TONES.length);
  });

  it('hides the glyph from assistive technology, because the word already says it', async () => {
    const el = await mount({ tone: 'danger' });
    expect(el.shadowRoot?.querySelector('.mark')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('uses the error state when the decorative glyph has no status words to repeat', async () => {
    const el = await mount({ label: '   ', tone: 'danger' });
    expect(el.shadowRoot?.querySelector('.pill')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    // U-018: the block carries no role; the assertive channel is the announcer.
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('role')).toBe(false);
    expect(el.shadowRoot?.querySelector('.surface-live-alert')?.getAttribute('role')).toBe(
      'alert',
    );
  });

  it('is axe-clean with a decorative mark and visible status words', async () => {
    const result = await axe.run(await mount({ label: 'Needs attention', tone: 'danger' }), {
      rules: { 'color-contrast': { enabled: false }, 'target-size': { enabled: false } },
    });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });

  it('reflects the tone to the host, where the palette selectors can see it', async () => {
    // The palette blocks live in the token layer's global stylesheet, whose
    // selectors only match the document tree. On a shadow node the attribute
    // would match nothing and every pill would render neutral.
    const el = await mount({ tone: 'success' });
    expect(el.getAttribute('data-palette')).toBe('success');
  });

  it('carries no palette at all for neutral, rather than one that resolves to nothing', async () => {
    // There is no [data-palette='neutral'] block — neutral is the base rule.
    // Setting the attribute anyway would match nothing, and the pill would
    // inherit whatever palette an ancestor had set instead of being neutral.
    const el = await mount({ tone: 'neutral' });
    expect(el.hasAttribute('data-palette')).toBe(false);
  });

  it('drops the palette again when the tone goes back to neutral', async () => {
    const el = await mount({ tone: 'danger' });
    expect(el.getAttribute('data-palette')).toBe('danger');
    el.tone = 'neutral';
    await el.updateComplete;
    expect(el.hasAttribute('data-palette')).toBe(false);
  });

  it('falls back to neutral for a tone nobody defined', async () => {
    const el = await mount({ tone: 'critical' as PillTone });
    expect(el.hasAttribute('data-palette')).toBe(false);
    expect(text(el, '.mark')).toBe(text(await mount({ tone: 'neutral' }), '.mark'));
  });

  it('shows the designed state instead of the pill for empty and error', async () => {
    for (const state of ['empty', 'error'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.pill'), `${state} kept the pill`).toBeNull();
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
    }
  });

  it('keeps the pill under the notice while arriving, so the box is the pill\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): an unreachable spacer while loading, readable while streaming.
    const loading = await mount({ state: 'loading' });
    const spacer = loading.shadowRoot?.querySelector('.pill')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved .pill')).not.toBeNull();
    expect(streaming.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    expect(streaming.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('streaming');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'done' as StatusPill['state'] });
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

  it('keeps showing the last known status, stale-marked, while offline', async () => {
    const el = await mount({ state: 'offline' });
    expect(text(el, '.label')).toBe('Needs attention');
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });
});

describe('StatusPill entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(StatusPillEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(StatusPillEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits', () => {
    expect(StatusPillEntry.parts).toEqual(['root', 'mark', 'label', 'state', 'state-glyph', 'state-action']);
  });

  it('names its tones as roles, never as hues', () => {
    // The same rule the token names follow: "danger" stays true when the
    // tenant accent changes, "red" does not.
    expect(PILL_TONES).toEqual(['neutral', 'info', 'success', 'warning', 'danger']);
  });

  it('emits nothing — a pill reports, it does not decide', () => {
    expect(Object.keys(StatusPillEntry.events)).toEqual([]);
  });
});
