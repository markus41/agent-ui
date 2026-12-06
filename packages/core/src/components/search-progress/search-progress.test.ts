import { describe, it, expect, beforeEach, vi } from 'vitest';
import './search-progress.js';
import {
  SearchProgress as SearchProgressClass,
  SearchProgressEntry,
  SEARCH_ACTIVITY_LIMIT,
  SEARCH_DETAIL_LIMIT,
  type SearchProgress,
  type SearchOutcome,
} from './search-progress.js';
import styles from './search-progress.css?inline';

async function mount(props: Partial<SearchProgress> = {}): Promise<SearchProgress> {
  const el = document.createElement('aui-search-progress') as SearchProgress;
  Object.assign(el, { activity: 'Searching Microsoft 365', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function part(el: SearchProgress, name: string): Element | null {
  return el.shadowRoot?.querySelector(`[part~='${name}']`) ?? null;
}

function text(el: SearchProgress, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('SearchProgress element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('names the running stage', async () => {
    const el = await mount();
    expect(part(el, 'root')?.getAttribute('data-outcome')).toBe('running');
    expect(text(el, '.status')).toBe('Searching Microsoft 365');
  });

  it.each([
    ['running', '', 'Searching Microsoft 365', 'neutral'],
    ['completed', '', 'Searching Microsoft 365 — done.', 'success'],
    ['failed', '', "Searching Microsoft 365 didn't finish.", 'danger'],
    ['timed_out', '', 'Searching Microsoft 365 timed out.', 'warning'],
    ['cancelled', '', 'Searching Microsoft 365 stopped.', 'neutral'],
  ])('distinguishes %s by shape, words, and palette — not colour alone', async (outcome, _unused, spoken, palette) => {
    const el = await mount({ outcome: outcome as SearchOutcome });
    expect(part(el, 'root')?.getAttribute('data-outcome')).toBe(outcome);
    expect(part(el, 'root')?.getAttribute('data-palette')).toBe(palette);
    expect(text(el, '.status')).toBe(spoken);
    // Every outcome except running draws a real stroke glyph; running draws
    // the breathing dots instead. Either way the mark is decoration only.
    expect(part(el, 'indicator')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws a different glyph shape for every terminal outcome', async () => {
    const shapes = new Map<SearchOutcome, string>();
    for (const outcome of ['completed', 'failed', 'timed_out', 'cancelled'] as const) {
      const el = await mount({ outcome });
      const svg = part(el, 'indicator')?.querySelector('svg');
      shapes.set(outcome, svg?.innerHTML ?? '');
      el.remove();
    }
    const drawn = [...shapes.values()];
    expect(new Set(drawn).size).toBe(drawn.length);
  });

  it('cancelled reads as a stop, not as a quieter failure', async () => {
    const failed = await mount({ outcome: 'failed' });
    const cancelled = await mount({ outcome: 'cancelled' });
    expect(part(failed, 'root')?.getAttribute('data-palette')).toBe('danger');
    expect(part(cancelled, 'root')?.getAttribute('data-palette')).not.toBe('danger');
    expect(text(cancelled, '.status')).not.toContain("didn't finish");
    expect(text(cancelled, '.detail')).not.toMatch(/send it again/i);
  });

  it('gives failed and timed_out different words, unlike HomeChat.razor today', async () => {
    // The measured gap this component fixes: FailureCopy(HomeAssistantFailure)
    // in HomeChat.razor has no TimedOut arm, so a timeout and an ordinary
    // failure render byte-identical text there. This element must not repeat
    // that.
    const failed = await mount({ outcome: 'failed' });
    const timedOut = await mount({ outcome: 'timed_out' });
    expect(text(failed, '.status')).not.toBe(text(timedOut, '.status'));
    expect(text(failed, '.detail')).not.toBe(text(timedOut, '.detail'));
  });

  it('reads host-declared elapsed seconds without owning a clock', async () => {
    vi.useFakeTimers();
    try {
      const el = await mount({ elapsedSeconds: 14 });
      expect(text(el, '.status')).toBe('Searching Microsoft 365 · 14s');
      await vi.advanceTimersByTimeAsync(30_000);
      await el.updateComplete;
      // Thirty seconds of wall clock changes nothing: this element only
      // reads elapsedSeconds from the host, on render, and never ticks it.
      expect(text(el, '.status')).toBe('Searching Microsoft 365 · 14s');
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats a null elapsed as unknown, not as zero', async () => {
    const el = await mount({ elapsedSeconds: null });
    expect(text(el, '.status')).toBe('Searching Microsoft 365');
    expect(text(el, '.status')).not.toContain('0s');
  });

  it('offers Stop only while running and cancellable', async () => {
    const idle = await mount({ cancellable: true, outcome: 'running' });
    const cancelIdle = part(idle, 'cancel-button') as HTMLButtonElement | null;
    expect(cancelIdle?.disabled).toBe(false);

    for (const outcome of ['completed', 'failed', 'timed_out', 'cancelled'] as const) {
      const el = await mount({ cancellable: true, outcome });
      const button = part(el, 'cancel-button') as HTMLButtonElement | null;
      expect(button?.disabled).toBe(true);
      el.remove();
    }

    const notCancellable = await mount({ cancellable: false, outcome: 'running' });
    expect((part(notCancellable, 'cancel-button') as HTMLButtonElement | null)?.disabled).toBe(true);
  });

  it('reserves the cancel column instead of removing the control', async () => {
    // `visibility`, never `display`/`[hidden]`: the column stays in the box
    // whether or not Stop is actionable.
    const el = await mount({ cancellable: false, outcome: 'running' });
    const button = part(el, 'cancel-button');
    expect(button?.hasAttribute('hidden')).toBe(false);
    expect(part(el, 'cancel-slot')?.hasAttribute('hidden')).toBe(false);
  });

  it('requests a cancel and never mutates outcome itself', async () => {
    const el = await mount({ cancellable: true, outcome: 'running' });
    const handler = vi.fn();
    el.addEventListener('aui-search-progress-cancel-requested', handler);
    (part(el, 'cancel-button') as HTMLButtonElement).click();
    expect(handler).toHaveBeenCalledTimes(1);
    const event = handler.mock.calls[0]![0] as CustomEvent;
    expect(event.detail).toEqual({ activity: 'Searching Microsoft 365' });
    expect(event.bubbles).toBe(true);
    expect(event.composed).toBe(true);
    // Cancelling is a request, not an act: the element does not decide it
    // succeeded.
    expect(el.outcome).toBe('running');
  });

  it('never renders a consent-shaped label on its own control', async () => {
    const el = await mount({ cancellable: true, outcome: 'running' });
    const label = part(el, 'cancel-button')?.textContent?.trim().toLowerCase() ?? '';
    for (const phrase of ['approve', 'confirm', 'allow', 'run it']) {
      expect(label).not.toContain(phrase);
    }
  });

  it('lets a host override the honest next step, and falls back to one otherwise', async () => {
    const withDetail = await mount({ outcome: 'failed', detail: 'Try again from the composer.' });
    expect(text(withDetail, '.detail')).toBe('Try again from the composer.');

    const withoutDetail = await mount({ outcome: 'failed' });
    expect(text(withoutDetail, '.detail')).not.toBe('');
    expect(text(withoutDetail, '.detail').toLowerCase()).not.toContain('sorry');
  });

  it('keeps the detail line mounted even when it has nothing to say', async () => {
    const el = await mount({ outcome: 'running' });
    expect(part(el, 'detail')).not.toBeNull();
    expect(text(el, '.detail')).toBe('');
  });

  it('renders an honest error for malformed required activity', async () => {
    for (const activity of [null, { unsafe: true }, 'x'.repeat(SEARCH_ACTIVITY_LIMIT + 1)]) {
      const el = await mount({ activity: activity as unknown as string });
      expect(part(el, 'root')).toBeNull();
      expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
      el.remove();
    }
  });

  it('treats an unrecognised outcome as an honest error rather than a blank frame', async () => {
    const el = await mount({ outcome: 'bogus' as SearchOutcome });
    expect(part(el, 'root')).toBeNull();
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
  });

  it('omits oversized optional detail without changing the host value', async () => {
    const oversized = 'x'.repeat(SEARCH_DETAIL_LIMIT + 1);
    const el = await mount({ outcome: 'running', detail: oversized });
    expect(text(el, '.detail')).toBe('');
    expect(el.detail).toBe(oversized);
  });

  it('keeps the last known activity and outcome on screen while offline', async () => {
    const el = await mount({ outcome: 'failed', state: 'offline' });
    expect(part(el, 'root')?.hasAttribute('hidden')).toBe(false);
    expect(part(el, 'root')?.textContent).toContain('Searching Microsoft 365');
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('draws the reserved-box silhouette while loading, over the same box ready fills', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = part(el, 'state')?.querySelector('.state-skeleton');
    expect(skeleton).not.toBeNull();
    expect(part(el, 'root')?.closest('.state-keep-content')?.hasAttribute('inert')).toBe(true);
  });

  it('switches the running mark off under reduced motion rather than freezing mid-pulse', () => {
    expect(String(SearchProgressClass.styles)).toContain(styles);
    expect(styles).toContain('@keyframes');
    expect(styles).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.dot\s*\{[^}]*animation: none/);
  });

  it('preserves the outcome marks under forced colors', () => {
    const forced = styles.slice(styles.indexOf('@media (forced-colors: active)'));
    expect(forced).toContain('forced-color-adjust: none');
  });
});

describe('SearchProgress entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(SearchProgressEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(SearchProgressEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits', () => {
    expect([...SearchProgressEntry.parts].sort()).toEqual(
      ['body', 'cancel-button', 'cancel-slot', 'detail', 'indicator', 'root', 'state', 'state-action', 'state-glyph', 'status'].sort(),
    );
  });

  it('never claims a progress fraction — no value/max prop exists', () => {
    expect(Object.keys(SearchProgressEntry.props.shape)).not.toContain('value');
    expect(Object.keys(SearchProgressEntry.props.shape)).not.toContain('max');
  });

  it('reports cancel as a request, never a decision', () => {
    expect(Object.keys(SearchProgressEntry.events)).toEqual(['CancelRequested']);
  });

  it('rejects a blank or oversized activity at the declarative boundary', () => {
    const base = { activity: 'Searching Microsoft 365', outcome: 'running' as const, state: 'ready' as const };
    expect(SearchProgressEntry.props.safeParse({ ...base, activity: '   ' }).success).toBe(false);
    expect(
      SearchProgressEntry.props.safeParse({ ...base, activity: 'x'.repeat(SEARCH_ACTIVITY_LIMIT + 1) }).success,
    ).toBe(false);
  });

  it('rejects an outcome outside the designed five', () => {
    const base = { activity: 'Searching Microsoft 365', state: 'ready' as const };
    expect(SearchProgressEntry.props.safeParse({ ...base, outcome: 'succeeded' }).success).toBe(false);
  });
});
