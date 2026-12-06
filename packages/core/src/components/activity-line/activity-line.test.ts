import { describe, it, expect, beforeEach } from 'vitest';
import './activity-line.js';
import {
  ACTIVITY_DETAIL_LIMIT,
  ACTIVITY_TEXT_LIMIT,
  ActivityLine as ActivityLineClass,
  ActivityLineEntry,
  type ActivityLine,
} from './activity-line.js';
import styles from './activity-line.css?inline';
import { setLocaleContext } from '../../localization.js';

async function mount(props: Partial<ActivityLine> = {}): Promise<ActivityLine> {
  const el = document.createElement('aui-activity-line') as ActivityLine;
  Object.assign(el, { activity: 'Reading your intake folder', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function part(el: ActivityLine, name: string): Element | null {
  return el.shadowRoot?.querySelector(`[part~='${name}']`) ?? null;
}

function text(el: ActivityLine, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('ActivityLine element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('says what is being done in one line', async () => {
    const el = await mount();
    expect(text(el, '.activity')).toBe('Reading your intake folder');
    expect(part(el, 'root')?.getAttribute('data-phase')).toBe('working');
  });

  it('localizes the built-in spoken phase and reacts to provider changes', async () => {
    const el = await mount({ phase: 'working' });
    setLocaleContext(el, {
      messages: ({ id, defaultMessage }) => id === 'activityLine.phase.working' ? 'Trabajando' : defaultMessage,
    });
    await el.updateComplete;
    expect(text(el, '.spoken')).toBe('Trabajando');
  });

  it('is a live region, so a phase change is announced rather than silently repainted', async () => {
    const el = await mount();
    const region = part(el, 'root');
    expect(region?.getAttribute('role')).toBe('status');
    expect(region?.getAttribute('aria-atomic')).toBe('true');
    el.phase = 'succeeded';
    await el.updateComplete;
    expect(part(el, 'root')).toBe(region);
  });

  it('keeps the line on screen, live, under offline and streaming', async () => {
    // The last true thing said stays on screen, beside the mark that says
    // whether it may still be current.
    for (const state of ['offline', 'streaming'] as const) {
      const el = await mount({ state });
      const line = part(el, 'root');
      expect(line?.hasAttribute('hidden')).toBe(false);
      expect(line?.closest('.state-keep-content')?.hasAttribute('inert')).toBeFalsy();
      el.remove();
    }
  });

  it('keeps the line as an unreachable spacer while loading, so the box is the line\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the line is last render's content, not this one's, since
    // nothing has been said yet to keep.
    const el = await mount({ state: 'loading' });
    const line = part(el, 'root');
    expect(line?.hasAttribute('hidden')).toBe(false);
    const spacer = line?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });

  it.each([
    ['working', '', 'Working'],
    ['succeeded', '✓', 'Done'],
    ['failed', '✕', 'Did not finish'],
  ])('distinguishes %s by shape and by words, not only by colour', async (phase, glyph, spoken) => {
    const el = await mount({ phase: phase as ActivityLine['phase'] });
    expect(text(el, '.mark')).toBe(glyph);
    expect(text(el, '.spoken')).toBe(spoken);
    expect(part(el, 'mark')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('falls back to working when handed a phase it does not know', async () => {
    const el = await mount({ phase: 'pending' as ActivityLine['phase'] });
    expect(part(el, 'root')?.getAttribute('data-phase')).toBe('working');
    expect(el.phase).toBe('pending');
  });

  it('renders an honest error and no unbounded activity for malformed required text', async () => {
    for (const activity of [null, { unsafe: true }, 'x'.repeat(ACTIVITY_TEXT_LIMIT + 1)]) {
      const el = await mount({ activity: activity as unknown as string });
      // `error` is a destination, not a placeholder: the base class routes
      // it through the state block alone, and the line is never mounted.
      expect(part(el, 'root')).toBeNull();
      expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
      expect(text(el, '.activity')).toBe('');
      expect(el.shadowRoot?.textContent).not.toContain('x'.repeat(ACTIVITY_TEXT_LIMIT + 1));
      el.remove();
    }
  });

  it('shows the qualifier only when there is one', async () => {
    const detailed = await mount({ detail: '12 documents' });
    expect(part(detailed, 'detail')?.hasAttribute('hidden')).toBe(false);
    expect(text(detailed, '.detail')).toBe('12 documents');
    expect(part(detailed, 'detail')?.getAttribute('dir')).toBe('auto');

    const bare = await mount();
    expect(part(bare, 'detail')?.hasAttribute('hidden')).toBe(true);
  });

  it('omits malformed and oversized optional detail without changing the host value', async () => {
    for (const detail of [{ unsafe: true }, 'x'.repeat(ACTIVITY_DETAIL_LIMIT + 1)]) {
      const el = await mount({ detail: detail as unknown as string });
      expect(part(el, 'detail')?.hasAttribute('hidden')).toBe(true);
      expect(text(el, '.detail')).toBe('');
      expect(el.detail).toBe(detail);
      el.remove();
    }
  });

  it('lets host-authored activity establish its own bidi direction', async () => {
    const el = await mount({ activity: 'قراءة مجلد الاستلام' });
    expect(part(el, 'activity')?.getAttribute('dir')).toBe('auto');
  });

  it('switches the pulse off under reduced motion rather than freezing it mid-pulse', () => {
    // Asserted against the source stylesheet, and separately that the element
    // carries exactly that text: reading rules back out of the shadow root
    // depends on whether the environment supports adoptedStyleSheets, and this
    // claim is about the design, not about happy-dom. A duration token cannot
    // flatten a @keyframes animation, so the switch has to be explicit.
    expect(String(ActivityLineClass.styles)).toContain(styles);
    expect(styles).toContain('@keyframes');
    expect(styles).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\{[^}]*animation: none/);
  });

  it('preserves phase marks under forced colors and keeps long lines bounded', () => {
    const forced = styles.slice(styles.indexOf('@media (forced-colors: active)'));
    expect(forced).toContain('CanvasText');
    expect(forced).toContain('forced-color-adjust: none');
    expect(styles).toContain('text-overflow: ellipsis');
    expect(styles).toContain('white-space: nowrap');
  });

  it('announces the designed state instead of the line when it has nothing to keep', async () => {
    const el = await mount({ state: 'empty' });
    expect(part(el, 'root')).toBeNull();
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('draws one bar while loading, the shape of the one line it is', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = part(el, 'state')?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(1);
    expect(skeleton?.textContent?.trim()).toBe('');
    expect(part(el, 'root')?.closest('.state-keep-content')?.hasAttribute('inert')).toBe(true);
  });

  it('shows the live indicator beside the line it already has while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(part(el, 'root')?.hasAttribute('hidden')).toBe(false);
    expect(part(el, 'state')?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps the line under offline and marks it stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(part(el, 'root')?.hasAttribute('hidden')).toBe(false);
    expect(part(el, 'root')?.textContent).toContain('Reading your intake folder');
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('offline');
    expect(part(el, 'state')?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('replaces the line with the error state, which is a different fact', async () => {
    const el = await mount({ state: 'error' });
    expect(part(el, 'root')).toBeNull();
    expect(part(el, 'state')?.querySelector('[part~="state-glyph"]')).not.toBeNull();
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'busy' as ActivityLine['state'] });
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('ActivityLine entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ActivityLineEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ActivityLineEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('is display-only: nothing to press, nothing reported', async () => {
    // A control in a progress line would be a decision hiding in a status
    // message. Decisions belong in ActionCard (this repo's issue #18).
    expect(Object.keys(ActivityLineEntry.events)).toEqual([]);
    expect(ActivityLineEntry.acceptsChildren).toBe(false);
    const el = await mount({ phase: 'failed' });
    expect(el.shadowRoot?.querySelectorAll('button, a[href], input').length).toBe(0);
  });

  it('declares exactly the parts it emits', () => {
    expect([...ActivityLineEntry.parts].sort()).toEqual(['activity', 'detail', 'mark', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('rejects blank or oversized activity and detail at the declarative boundary', () => {
    const base = { activity: 'Reading', phase: 'working' as const, state: 'ready' as const };
    expect(ActivityLineEntry.props.safeParse({ ...base, activity: '   ' }).success).toBe(false);
    expect(
      ActivityLineEntry.props.safeParse({
        ...base,
        activity: 'x'.repeat(ACTIVITY_TEXT_LIMIT + 1),
      }).success,
    ).toBe(false);
    expect(
      ActivityLineEntry.props.safeParse({
        ...base,
        detail: 'x'.repeat(ACTIVITY_DETAIL_LIMIT + 1),
      }).success,
    ).toBe(false);
  });
});
