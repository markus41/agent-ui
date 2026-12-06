import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import './honest-state.js';
import { HonestStateEntry, HONEST_STATUSES, type HonestState } from './honest-state.js';
import { setLocaleContext } from '../../localization.js';

async function mount(props: Partial<HonestState> = {}): Promise<HonestState> {
  const el = document.createElement('aui-honest-state') as HonestState;
  Object.assign(el, { label: 'Files waiting in intake', status: 'unwired', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function query(el: HonestState, selector: string): Element | null {
  return el.shadowRoot?.querySelector(selector) ?? null;
}

function text(el: HonestState, selector: string): string {
  return query(el, selector)?.textContent?.trim() ?? '';
}

function stateKind(el: HonestState): string | null {
  return query(el, '.state')?.getAttribute('data-kind') ?? null;
}

describe('HonestState element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('localizes built-in unmeasured copy and preserves host-supplied wording', async () => {
    const el = await mount({ status: 'empty' });
    setLocaleContext(el, {
      messages: ({ id, defaultMessage }) => id === 'honestState.empty' ? 'Todavía no hay nada aquí.' : defaultMessage,
    });
    await el.updateComplete;
    expect(text(el, '.note')).toBe('Todavía no hay nada aquí.');

    el.emptyCopy = 'Host wording';
    await el.updateComplete;
    expect(text(el, '.note')).toBe('Host wording');
  });

  it('draws the figure when, and only when, the source measured it', async () => {
    const el = await mount({ status: 'measured', value: '12' });
    expect(text(el, '.value')).toBe('12');
    expect(query(el, '.note')).toBeNull();
  });

  it('draws a measured ZERO — the one figure that is real and looks like an absence', async () => {
    // A measured zero is a fact and must survive. The defect is a zero shown
    // for any OTHER reason, which the cases below are about.
    const el = await mount({ status: 'measured', value: '0' });
    expect(text(el, '.value')).toBe('0');
  });

  it.each(['empty', 'unavailable', 'unwired'] as const)(
    'renders words and NO figure element at all for status "%s"',
    async (status) => {
      // Not "renders an empty figure", and not "hides the figure": the element
      // is absent from the tree. Nothing a stylesheet or a screen reader can
      // reach reads as a number.
      const el = await mount({ status, value: '12' });
      expect(query(el, '.value')).toBeNull();
      expect(text(el, '.note').length).toBeGreaterThan(0);
    },
  );

  it('gives each non-measured status its own sentence', async () => {
    const copy = new Map<string, string>();
    for (const status of ['empty', 'unavailable', 'unwired'] as const) {
      const el = await mount({ status });
      copy.set(status, text(el, '.note'));
      document.body.innerHTML = '';
    }
    // Three facts, three sentences. Two of them sharing wording is the whole
    // failure TrailsListView's header names: "no trails yet" over a store
    // nobody could read.
    expect(new Set(copy.values()).size).toBe(3);
  });

  it('interrupts for a failed read and does not for an empty one', async () => {
    const unavailable = await mount({ status: 'unavailable' });
    expect(query(unavailable, '.announcement')?.getAttribute('role')).toBe('alert');
    expect(query(unavailable, '.announcement')?.getAttribute('aria-live')).toBe('assertive');
    document.body.innerHTML = '';

    const empty = await mount({ status: 'empty' });
    expect(query(empty, '.announcement')?.getAttribute('role')).toBe('status');
    expect(query(empty, '.announcement')?.getAttribute('aria-live')).toBe('polite');
    document.body.innerHTML = '';

    const unwired = await mount({ status: 'unwired' });
    expect(query(unwired, '.announcement')?.getAttribute('role')).toBe('status');
  });

  it('puts no live region around a measured figure', async () => {
    // A dashboard of live regions announces the whole screen whenever any one
    // number moves, which is how people learn to switch the screen reader's
    // announcements off.
    const el = await mount({ status: 'measured', value: '12' });
    expect(query(el, '.announcement')?.hasAttribute('role')).toBe(false);
    expect(query(el, '.announcement')?.getAttribute('aria-live')).toBe('off');
  });

  it('keeps one live-region node through loading, failure, and recovery without stale content', async () => {
    const el = await mount({ status: 'measured', value: '12' });
    const announcement = query(el, '.announcement');
    expect(text(el, '.value')).toBe('12');

    el.state = 'loading';
    await el.updateComplete;
    await el.updateComplete;
    expect(query(el, '.announcement')).toBe(announcement);
    // Not null any more: the reserved-size contract keeps the reading in the
    // tree as the spacer, hidden in ink and inert, so its box is the one
    // measured (`docs/components/states.md`, "Reserved size").
    const spacer = query(el, '.state-keep-content');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.querySelector('.root')).not.toBeNull();
    expect(stateKind(el)).toBe('loading');
    // U-018 (#96): the wrapper announces the honest STATUS, never a surface
    // state. A surface transition belongs to the channels, so the wrapper goes
    // silent and the polite channel carries the words exactly once.
    expect(announcement?.hasAttribute('role')).toBe(false);
    expect(query(el, '.surface-live-status')?.textContent).toContain('Reading the source');

    el.state = 'error';
    await el.updateComplete;
    await el.updateComplete;
    expect(query(el, '.announcement')).toBe(announcement);
    expect(stateKind(el)).toBe('error');
    expect(announcement?.hasAttribute('role')).toBe(false);
    expect(query(el, '.surface-live-alert')?.textContent?.trim()).not.toBe('');
    expect(query(el, '.surface-live-status')?.textContent).toBe('');

    el.state = 'ready';
    await el.updateComplete;
    expect(query(el, '.announcement')).toBe(announcement);
    expect(text(el, '.value')).toBe('12');
    expect(query(el, '.state')).toBeNull();
    expect(announcement?.hasAttribute('role')).toBe(false);
  });

  it('takes the supplied copy over the built-in wording', async () => {
    const el = await mount({
      status: 'unavailable',
      unavailableCopy: 'We could not check your intake folder just now.',
    });
    expect(text(el, '.note')).toBe('We could not check your intake folder just now.');
  });

  it('falls back to wording rather than a blank box when the caller supplies none', async () => {
    const el = await mount({ status: 'empty', emptyCopy: '   ' });
    expect(text(el, '.note').length).toBeGreaterThan(0);
  });

  it('resolves an unrecognised status to error, never to a figure', async () => {
    // The status a model will eventually invent. "loaded" is not "measured",
    // and guessing that it is would be exactly the fabricated reading this
    // component exists to prevent.
    const el = await mount({ status: 'loaded' as HonestState['status'], value: '12' });
    expect(query(el, '.value')).toBeNull();
    expect(query(el, '.root')).toBeNull();
    expect(stateKind(el)).toBe('error');
  });

  it('resolves a measured reading with no figure to error', async () => {
    // "Measured" with nothing in it is an authoring defect that renders
    // perfectly: an empty figure slot reads as a missing number rather than a
    // missing measurement.
    const el = await mount({ status: 'measured', value: '   ' });
    expect(query(el, '.root')).toBeNull();
    expect(stateKind(el)).toBe('error');
  });

  it('resolves an unlabelled reading to error — a figure nobody can interpret', async () => {
    const el = await mount({ status: 'measured', value: '12', label: '  ' });
    expect(query(el, '.value')).toBeNull();
    expect(stateKind(el)).toBe('error');
  });

  it('coerces an unrecognised surface state to error rather than a blank frame', async () => {
    const el = await mount({ state: 'blank' as HonestState['state'] });
    expect(stateKind(el)).toBe('error');
  });

  it.each(['empty', 'error'] as const)(
    'shows the designed state instead of the reading in %s',
    async (state) => {
      const el = await mount({ status: 'measured', value: '12', state });
      expect(query(el, '.root')).toBeNull();
      expect(query(el, '.value')).toBeNull();
      expect(stateKind(el)).toBe(state);
    },
  );

  it.each(['loading', 'streaming'] as const)(
    'keeps the reading in the tree as the reserved-box spacer in %s',
    async (state) => {
      // The reserved-size contract lays the notice over the reading rather
      // than replacing it (`docs/components/states.md`, "Reserved size"), so
      // `.root`/`.value` stay in the tree for both arrival states — hidden in
      // ink and inert under `loading`, live and readable under `streaming`.
      const el = await mount({ status: 'measured', value: '12', state });
      expect(query(el, '.root')).not.toBeNull();
      expect(query(el, '.value')?.textContent).toBe('12');
      const spacer = query(el, '.state-keep-content');
      expect(spacer?.querySelector('.root')).not.toBeNull();
      if (state === 'loading') {
        expect(spacer?.hasAttribute('inert')).toBe(true);
        expect(spacer?.getAttribute('aria-hidden')).toBe('true');
      } else {
        expect(spacer?.hasAttribute('inert')).toBe(false);
        expect(spacer?.hasAttribute('aria-hidden')).toBe(false);
      }
      expect(stateKind(el)).toBe(state);
    },
  );

  it('keeps the last figure under offline, beside the stale marker', async () => {
    // An emptied tile reads as zero, which is the one misreading this
    // component exists to prevent.
    const el = await mount({ status: 'measured', value: '12', state: 'offline' });
    expect(query(el, '.value')?.textContent).toBe('12');
    expect(stateKind(el)).toBe('offline');
    expect(query(el, '.state .state-stale:not([hidden])')).not.toBeNull();
  });

  it('says offline what the screen shows, in both directions', async () => {
    // The copy is part of the behaviour here: a surface that keeps a stale
    // figure while telling the reader nothing is drawn is the dishonest
    // screen this component exists to prevent, and so is the reverse.
    // Reached by TRANSITION, so the polite channel is populated and can be
    // compared against the words on screen.
    const kept = await mount({ status: 'measured', value: '12' });
    kept.state = 'offline';
    await kept.updateComplete;
    expect(text(kept, '.state-detail')).toBe(
      'The reading kept here is the last answer this source gave, and nothing has updated it since.',
    );

    // A blank label is an authoring defect, so there was never a renderable
    // reading to keep — and the words say that instead.
    const bare = await mount({ status: 'measured', value: '12', label: '  ', state: 'offline' });
    expect(query(bare, '.value')).toBeNull();
    expect(text(bare, '.state-detail')).toBe('There was no reading to keep, so none is shown.');

    // One title across both, because the title is what the polite channel
    // announces: a heading that disagreed with the announcement would be the
    // same defect one channel over.
    expect(text(kept, '.state-title')).toBe(text(bare, '.state-title'));
    expect(text(kept, '.surface-live-status')).toContain(text(kept, '.state-title'));
  });

  it.each(['empty', 'unavailable', 'unwired'] as const)(
    'replaces a %s note under offline rather than leaving it standing',
    async (status) => {
      // Only a MEASURED figure survives the line dropping. "Nothing is here
      // yet" is a read that SUCCEEDED; leaving it up while the source cannot
      // be reached is the empty-versus-unavailable confusion in note form.
      const el = await mount({ status, label: 'Files waiting in intake', state: 'offline' });
      expect(query(el, '.root')).toBeNull();
      expect(query(el, '.note')).toBeNull();
      expect(stateKind(el)).toBe('offline');
    },
  );

  it('never promises that nothing is drawn while the figure is on screen', async () => {
    // The offline copy is read beside a kept figure in the common case, so it
    // may not claim the figure was withheld.
    const offline = HonestStateEntry.states.offline;
    expect(offline.detail).toBeTruthy();
    expect(offline.detail).not.toMatch(/nothing is drawn/i);
    const el = await mount({ status: 'measured', value: '12', state: 'offline' });
    expect(query(el, '.value')?.textContent).toBe('12');
    expect(query(el, '.state .state-detail')?.textContent?.trim()).toBe(offline.detail);
  });

  it('draws the label over the figure while loading', async () => {
    const el = await mount({ status: 'measured', value: '12', state: 'loading' });
    const skeleton = query(el, '.state-skeleton');
    expect(skeleton?.querySelector('.sk-line')).not.toBeNull();
    expect(skeleton?.querySelector('.sk-block')).not.toBeNull();
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('draws the live indicator while streaming', async () => {
    const el = await mount({ status: 'measured', value: '12', state: 'streaming' });
    expect(query(el, '.state .state-dots')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('gives the %s state its own glyph', async (state) => {
    const el = await mount({ status: 'measured', value: '12', state });
    expect(query(el, '.state [part~="state-glyph"]')).not.toBeNull();
  });

  it('reports that the one control was pressed', async () => {
    const el = await mount({ status: 'unwired', actionLabel: 'Open the intake folder' });
    const detail: unknown[] = [];
    el.addEventListener('aui-honest-state-action-activated', (event) =>
      detail.push((event as CustomEvent).detail),
    );
    el.shadowRoot?.querySelector<HTMLButtonElement>('.action')?.click();
    await el.updateComplete;
    expect(detail).toEqual([{ actionLabel: 'Open the intake folder' }]);
  });

  it('emits the action currently shown for retry and reconnect while preserving focus', async () => {
    const el = await mount({ state: 'error' });
    const detail: unknown[] = [];
    el.addEventListener('aui-honest-state-action-activated', (event) =>
      detail.push((event as CustomEvent).detail),
    );
    const action = query(el, '.state-action') as HTMLButtonElement;
    expect(action.textContent?.trim()).toBe('Retry');
    action.focus();
    action.click();

    el.state = 'offline';
    await el.updateComplete;
    const reconnect = query(el, '.state-action') as HTMLButtonElement;
    expect(reconnect).toBe(action);
    expect(document.activeElement).toBe(el);
    expect(el.shadowRoot?.activeElement).toBe(reconnect);
    expect(reconnect.textContent?.trim()).toBe('Reconnect');
    reconnect.click();

    expect(detail).toEqual([{ actionLabel: 'Retry' }, { actionLabel: 'Reconnect' }]);
  });

  it.each([
    { prop: 'label', value: 'l'.repeat(201) },
    { prop: 'value', value: 'v'.repeat(129), status: 'measured' },
    { prop: 'emptyCopy', value: 'e'.repeat(2_001) },
    { prop: 'unavailableCopy', value: 'u'.repeat(2_001) },
    { prop: 'unwiredCopy', value: 'w'.repeat(2_001) },
    { prop: 'actionLabel', value: 'a'.repeat(121) },
  ])('fails closed instead of rendering oversized $prop content', async ({ prop, value, status }) => {
    const el = await mount({
      status: (status ?? 'empty') as HonestState['status'],
      [prop]: value,
    } as Partial<HonestState>);
    expect(stateKind(el)).toBe('error');
    expect(query(el, '.root')).toBeNull();
    expect(el.shadowRoot?.textContent).not.toContain(value);
  });

  it('fails closed on runtime values that bypass the schema', async () => {
    const el = await mount({ label: 42 as unknown as string });
    expect(stateKind(el)).toBe('error');
    expect(query(el, '.root')).toBeNull();
  });

  it('omits the action from the DOM when there is none, rather than hiding it', async () => {
    // A `[hidden]` button is still a button to every focusable-element query,
    // and one with no label is a control a keyboard user can reach and cannot
    // identify — the failure tools/guards/keyboard.test.ts reports.
    const el = await mount({ status: 'empty', actionLabel: '' });
    expect(el.shadowRoot?.querySelectorAll('button').length).toBe(0);
  });

  it('uses no heading element, because it cannot see the outline it lands in', async () => {
    const el = await mount({ status: 'measured', value: '12' });
    expect(query(el, 'h1, h2, h3, h4, h5, h6')).toBeNull();
  });
});

describe('the figure is unforgeable, not merely unforged', () => {
  // This component's whole claim is that a figure CANNOT be rendered for an
  // unmeasured reading. The tests above prove the behaviour today; these two
  // pin the structure that keeps it true, because a behavioural test only
  // fails after someone has already written the branch that lies.
  const source = readFileSync(join(import.meta.dirname, 'honest-state.ts'), 'utf8');
  // Comments are prose, not code. `renderFigure`'s doc comment quotes the very
  // expression this scan forbids, in order to say that it does not compile —
  // counting that quotation would make this the fifth guard in the repository
  // to fail on its own documentation, and the lesson each of the other four
  // recorded is that doing so teaches people to delete the explanation rather
  // than fix the code. Strip first, match second.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('reads the value prop only behind a measured check', () => {
    // Two reads exist and both are guarded: the `stateKind` line that sends a
    // measured-but-empty reading to `error`, and the `takeReading` line that
    // mints the figure. Every `this.value` in the file is on a line that also
    // names `measured`, so a third read added anywhere else fails here before
    // it can reach a screen.
    const reads = code.split('\n').filter((line) => line.includes('this.value'));
    expect(reads.length, 'expected exactly the two guarded reads').toBe(2);
    expect(reads[0], 'the first read is no longer the measured-but-empty guard').toContain(
      "status === 'measured'",
    );
    expect(reads[1], 'the second read is no longer the single mint').toContain('as MeasuredFigure');
  });

  it('mints a MeasuredFigure in exactly one place', () => {
    // The cast is the seam. One cast, inside the `status === "measured"`
    // branch, is a structure; two casts is a convention, and a convention is
    // what six Razor files already had.
    const mints = code.match(/as MeasuredFigure/g) ?? [];
    expect(mints.length, 'MeasuredFigure has a second producer').toBe(1);
  });

  it('never exports the brand, so nothing outside this file can mint one', () => {
    expect(source).toContain('declare const MEASURED_READING: unique symbol;');
    expect(source).not.toMatch(/export\s+(type\s+)?MeasuredFigure/);
    expect(source).not.toMatch(/export\s+declare\s+const\s+MEASURED_READING/);
  });
});

describe('HonestState entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(HonestStateEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(HonestStateEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...HonestStateEntry.parts].sort()).toEqual(['action', 'label', 'note', 'root', 'state', 'state-action', 'state-glyph', 'value']);
  });

  it('offers the installer vocabulary and no more', () => {
    // Deliberately the four HomeOverviewMetricState answers minus Pending,
    // which is the catalog-wide `loading` state. A fifth status invented here
    // would fork the vocabulary the desktop already ships.
    expect([...HONEST_STATUSES]).toEqual(['measured', 'empty', 'unavailable', 'unwired']);
    expect(HonestStateEntry.props.shape.status?.description).toContain('measured');
  });

  it('bounds every caller-supplied string and emitted action label', () => {
    const shape = HonestStateEntry.props.shape;
    expect(shape.label!.safeParse('l'.repeat(201)).success).toBe(false);
    expect(shape.value!.safeParse('v'.repeat(129)).success).toBe(false);
    expect(shape.emptyCopy!.safeParse('e'.repeat(2_001)).success).toBe(false);
    expect(shape.unavailableCopy!.safeParse('u'.repeat(2_001)).success).toBe(false);
    expect(shape.unwiredCopy!.safeParse('w'.repeat(2_001)).success).toBe(false);
    expect(shape.actionLabel!.safeParse('a'.repeat(121)).success).toBe(false);
    expect(
      HonestStateEntry.events.ActionActivated!.detail.safeParse({ actionLabel: 'a'.repeat(121) })
        .success,
    ).toBe(false);
  });

  it('never apologises and never shrugs, in its own copy or its example', () => {
    const banned = /\b(sorry|apolog|oops|unfortunately|something went wrong|no data)\b/i;
    const shipped = [
      String(HonestStateEntry.preview?.props.emptyCopy ?? ''),
      String(HonestStateEntry.preview?.props.unavailableCopy ?? ''),
      String(HonestStateEntry.preview?.props.unwiredCopy ?? ''),
      String(HonestStateEntry.preview?.props.actionLabel ?? ''),
      String(HonestStateEntry.preview?.props.label ?? ''),
      ...Object.values(HonestStateEntry.states).map(
        (copy) => `${copy.title} ${copy.detail ?? ''} ${copy.action ?? ''}`,
      ),
    ].join(' ');
    expect(banned.test(shipped)).toBe(false);
  });
});
