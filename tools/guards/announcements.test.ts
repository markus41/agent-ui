// @vitest-environment jsdom
/**
 * One announcement per state transition (#96).
 *
 * Runs under jsdom, not the repo-wide happy-dom, for the same reason
 * `a11y.test.ts` does: happy-dom drops comment nodes inside `<svg>`, which
 * destroys Lit's binding markers, and several components render SVG. A sweep
 * over a mis-parsed tree would report on markup no browser ever sees.
 *
 * The rule this file makes executable: a surface's two persistent channels
 * (`role="status"` polite, `role="alert"` assertive) OWN state announcements.
 * The visible state block and any transient state notice carry the same words
 * on screen but no role, so assistive technology hears a transition exactly
 * once, on the channel that matches it, and `ready` clears both channels.
 *
 * The rule is about the STATE COPY, not about live regions in general. A
 * surface may keep other live regions for facts that are not a state
 * transition — a form's validation summary, an approval decision, a per-file
 * upload status, a flow's blocked reason — and those are left alone. What is
 * forbidden is a second exposed live region repeating the words the channel
 * has just announced.
 *
 * Manifest-driven: it walks whatever `getCatalog()` holds after the real
 * component directory is imported, so a component added years from now is
 * covered the moment it is registered. There is no per-component opt-in.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { html } from 'lit';
import { getCatalog, REQUIRED_STATES, type SurfaceState } from '@ahling_dev/agent-ui-core';
import { SurfaceElement, type SurfaceStateCopy } from '../../packages/core/src/surface-element.js';
import { loadRealCatalog } from './load-real-components.js';
import { mountEntry } from './a11y-harness.js';

const STATUS_CHANNEL = '.surface-live-status';
const ALERT_CHANNEL = '.surface-live-alert';
const LIVE_REGION_SELECTOR = '[role="status"],[role="alert"]';

/**
 * A live region a screen reader would actually reach.
 *
 * `hidden` and `aria-hidden="true"` take a node out of the accessibility tree,
 * on the node itself or on any ancestor inside the same shadow root — several
 * components keep their ready-state region mounted-but-hidden while a designed
 * state is showing, and a hidden region announces nothing.
 */
function isExposed(node: Element, root: ParentNode): boolean {
  let current: Element | null = node;
  while (current !== null && current !== (root as unknown as Element)) {
    if (current.hasAttribute('hidden')) return false;
    if (current.getAttribute('aria-hidden') === 'true') return false;
    current = current.parentElement;
  }
  return true;
}

/** Every exposed live region in the shadow tree that currently says something. */
export function speakingRegions(root: ShadowRoot | HTMLElement): Element[] {
  return [...root.querySelectorAll(LIVE_REGION_SELECTOR)].filter(
    (node) => isExposed(node, root) && (node.textContent ?? '').trim() !== '',
  );
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function describeRegion(node: Element): string {
  const role = node.getAttribute('role');
  const cls = node.getAttribute('class') ?? '';
  const text = (node.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  return `<${node.localName} role="${role}" class="${cls}">${text}`;
}

/**
 * The whole rule, as a pure function over a rendered shadow root.
 *
 * Shared by the catalog sweep and by the planted-violation cases below, so the
 * red proof exercises the same code path the gate does rather than a
 * paraphrase of it.
 */
export function announcementFailures(
  label: string,
  root: ShadowRoot,
  state: SurfaceState | 'ready',
  stateTitle?: string,
): string[] {
  const failures: string[] = [];
  const status = root.querySelector(STATUS_CHANNEL);
  const alert = root.querySelector(ALERT_CHANNEL);
  if (status === null || alert === null) {
    failures.push(`${label} [${state}] is missing a persistent live channel`);
    return failures;
  }

  const statusText = (status.textContent ?? '').trim();
  const alertText = (alert.textContent ?? '').trim();
  const speaking = speakingRegions(root);

  if (state === 'ready') {
    if (statusText !== '') failures.push(`${label} [ready] left the polite channel saying "${statusText}"`);
    if (alertText !== '') failures.push(`${label} [ready] left the assertive channel saying "${alertText}"`);
    return failures;
  }

  const expected = state === 'error' ? alert : status;
  const expectedName = state === 'error' ? 'assertive' : 'polite';
  const other = state === 'error' ? status : alert;
  const otherText = state === 'error' ? statusText : alertText;

  if ((expected.textContent ?? '').trim() === '') {
    failures.push(`${label} [${state}] said nothing on the ${expectedName} channel`);
  }
  if (otherText !== '') {
    failures.push(`${label} [${state}] also spoke on the other channel: "${otherText}"`);
  }
  if (expected.getAttribute('data-kind') !== state) {
    failures.push(
      `${label} [${state}] populated a channel marked data-kind="${expected.getAttribute('data-kind')}"`,
    );
  }
  if (other.hasAttribute('data-kind')) {
    failures.push(`${label} [${state}] left data-kind on the silent channel`);
  }
  // A duplicate is another exposed live region repeating the words the channel
  // has just announced — the visible state block or a transient notice that
  // kept a role. Any OTHER live region is a different fact and is none of this
  // guard's business; narrowing on the copy is what keeps the rule about #96
  // rather than about live regions in general.
  const announced = normalize(stateTitle ?? (expected.textContent ?? ''));
  const duplicates = speaking.filter(
    (node) => node !== expected && announced !== '' && normalize(node.textContent ?? '').includes(announced),
  );
  if (!speaking.includes(expected)) {
    failures.push(`${label} [${state}] populated a channel that is hidden from assistive technology`);
  }
  if (duplicates.length > 0) {
    failures.push(
      `${label} [${state}] is announced ${duplicates.length + 1} time(s), not once: ` +
        [expected, ...duplicates].map(describeRegion).join(' | '),
    );
  }
  return failures;
}

async function settle(element: HTMLElement): Promise<void> {
  const lit = element as HTMLElement & { updateComplete?: Promise<unknown> };
  await lit.updateComplete;
  await lit.updateComplete;
}

async function transition(element: HTMLElement, state: string): Promise<void> {
  element.setAttribute('state', state);
  await settle(element);
}

/**
 * The same rule for a component that predates `SurfaceElement`: the state copy
 * is announced exactly once, by whatever element carries the role.
 *
 * These entries hand-roll their state block and put `role="status"` /
 * `role="alert"` on it, which is their ONLY announcement — there are no
 * channels to move it to. De-roling them would make the transition silent, so
 * what is checked here is the invariant the whole file is about (once, not
 * twice) rather than who owns it.
 */
export function legacyAnnouncementFailures(
  label: string,
  root: ShadowRoot,
  state: SurfaceState | 'ready',
  stateTitle: string,
): string[] {
  const announced = normalize(stateTitle);
  const carrying = speakingRegions(root).filter((node) =>
    normalize(node.textContent ?? '').includes(announced),
  );
  if (state === 'ready') {
    return carrying.length === 0
      ? []
      : [`${label} [ready] still announces "${stateTitle}" from ${carrying.map(describeRegion).join(' | ')}`];
  }
  if (carrying.length === 1) return [];
  return [
    `${label} [${state}] is announced ${carrying.length} time(s), not once: ` +
      carrying.map(describeRegion).join(' | '),
  ];
}

/** Whether this element extends the base that mounts the two channels. */
function isSurface(element: HTMLElement): boolean {
  return element instanceof SurfaceElement;
}

/** Whether this surface has opted into announcing at all. */
function announcesTransitions(element: HTMLElement): boolean {
  return (element as unknown as { announcesStateTransitions: boolean }).announcesStateTransitions;
}

/**
 * Entries that do not extend `SurfaceElement` and so have no live channels.
 *
 * They pre-date the base class and still hand-roll a roled state block, which
 * is their single announcement — the `legacyAnnouncementFailures` rule holds
 * them to the same once-per-transition invariant. A RATCHET: this list may
 * shrink as entries are retrofitted onto the base class, and a new entry that
 * appeared here would be dodging the channel rule, so growth fails the gate.
 */
const NOT_YET_SURFACES = [
  'ActionCard',
  'Chart',
  'ChoiceRow',
  'DataGrid',
  'DiffView',
  'StatTile',
  'Stepper',
  'SurfaceShell',
  'Toggle',
  'ToolCallCard',
] as const;

describe('announcement guard', () => {
  beforeAll(loadRealCatalog);

  it('has components to sweep — a vacuous sweep passes forever', () => {
    expect(getCatalog().length).toBeGreaterThanOrEqual(5);
    expect(REQUIRED_STATES.length).toBe(5);
  });

  it('announces every state transition exactly once, on the matching channel', async () => {
    const failures: string[] = [];
    const skipped: string[] = [];
    const legacy: string[] = [];
    let swept = 0;

    for (const entry of getCatalog()) {
      const surface = await mountEntry(entry, 'ready');
      const channelled = isSurface(surface.element);
      if (channelled && !announcesTransitions(surface.element)) {
        skipped.push(entry.name);
        surface.cleanup();
        continue;
      }
      if (!channelled) legacy.push(entry.name);

      for (const state of REQUIRED_STATES) {
        const title = entry.states[state]?.title ?? '';
        await transition(surface.element, state);
        failures.push(
          ...(channelled
            ? announcementFailures(entry.name, surface.root, state, title)
            : legacyAnnouncementFailures(entry.name, surface.root, state, title)),
        );
        await transition(surface.element, 'ready');
        failures.push(
          ...(channelled
            ? announcementFailures(entry.name, surface.root, 'ready')
            : legacyAnnouncementFailures(entry.name, surface.root, 'ready', title)),
        );
        swept += 1;
      }
      surface.cleanup();
    }

    // The ratchet. A new entry that skipped `SurfaceElement` would otherwise
    // land under the weaker legacy rule without anything saying so.
    expect(legacy.filter((name) => !NOT_YET_SURFACES.includes(name as never))).toEqual([]);

    // Non-vacuity: the sweep must actually have driven transitions. A harness
    // that mounted nothing, or a detector that skipped every entry, would
    // otherwise report a clean pass over an empty set.
    expect(swept).toBeGreaterThanOrEqual((getCatalog().length - skipped.length) * REQUIRED_STATES.length);
    expect(swept).toBeGreaterThan(0);
    // Opting out is `announcesStateTransitions`, and it is meant to be rare —
    // a structural surface with nothing to say. Printed so a growing list is
    // visible in the run rather than quietly halving the sweep.
    console.log(
      `announcement sweep: ${skipped.length} silent entr(y/ies) [${skipped.join(', ')}], ` +
        `${legacy.length} without live channels [${legacy.join(', ')}]`,
    );
    expect(skipped.length).toBeLessThan(getCatalog().length / 2);
    expect(failures, `double or misrouted announcements:\n${failures.join('\n')}`).toEqual([]);
  }, 120000);
});

/**
 * The red proof, kept in the file rather than described in a commit message.
 *
 * Each probe plants exactly one way a surface can announce a transition twice
 * or on the wrong channel, and asserts the shared checker above reports it. If
 * the checker is ever weakened into a pass-everything shape, these fail.
 */
const PROBE_COPY = {
  loading: { title: 'Working out the figure' },
  streaming: { title: 'The figure is still settling' },
  empty: { title: 'Nothing to measure yet', action: 'Widen the period' },
  error: { title: 'Could not work out the figure', action: 'Retry' },
  offline: { title: 'Showing the last known figure', action: 'Reconnect' },
  ready: { title: 'Figure' },
} as const satisfies SurfaceStateCopy;

class QuietProbe extends SurfaceElement {
  static override stateCopy: SurfaceStateCopy = PROBE_COPY;

  protected override renderReady() {
    return html`<p class="ready-body">42</p>`;
  }
}
customElements.define('announce-probe-quiet', QuietProbe);

/** The landed defect: the visible state block repeats the copy under a role. */
class DoubleProbe extends SurfaceElement {
  static override stateCopy: SurfaceStateCopy = PROBE_COPY;

  protected override renderReady() {
    return html`<p class="ready-body">42</p>`;
  }

  protected override renderStateBlock(kind: SurfaceState = 'error') {
    const copy = DoubleProbe.stateCopy[kind];
    return html`<div class="state" part="state" data-kind=${kind} role=${kind === 'error' ? 'alert' : 'status'}>
      <span class="state-title">${copy.title}</span>
    </div>`;
  }
}
customElements.define('announce-probe-double', DoubleProbe);

/** A transient notice under `role="status"` beside the body — the same defect. */
class NoticeProbe extends SurfaceElement {
  static override stateCopy: SurfaceStateCopy = PROBE_COPY;

  protected override renderReady() {
    return html`<p class="ready-body">42</p>`;
  }

  override render() {
    const kind = this.stateKind;
    return this.renderSurface(html`<div class="root">
      <p class="ready-body">42</p>
      ${kind === 'ready'
        ? ''
        : html`<span class="state state-notice" part="state" role="status"
            >${NoticeProbe.stateCopy[kind].title}</span
          >`}
    </div>`);
  }
}
customElements.define('announce-probe-notice', NoticeProbe);

async function mountProbe(tag: string): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.append(container);
  const element = document.createElement(tag);
  container.append(element);
  await settle(element);
  return element;
}

describe('announcement guard — planted violations', () => {
  it('passes a surface whose channels alone announce', async () => {
    const element = await mountProbe('announce-probe-quiet');
    const root = element.shadowRoot!;
    await transition(element, 'loading');
    expect(announcementFailures('QuietProbe', root, 'loading', PROBE_COPY.loading.title)).toEqual([]);
    await transition(element, 'error');
    expect(announcementFailures('QuietProbe', root, 'error', PROBE_COPY.error.title)).toEqual([]);
    await transition(element, 'ready');
    expect(announcementFailures('QuietProbe', root, 'ready')).toEqual([]);
  });

  it('reports a visible state block that repeats the copy under a role', async () => {
    const element = await mountProbe('announce-probe-double');
    const root = element.shadowRoot!;
    await transition(element, 'loading');
    const reported = announcementFailures(
      'DoubleProbe', root, 'loading', PROBE_COPY.loading.title,
    ).join('\n');
    expect(reported).toMatch(/announced 2 time\(s\), not once/);
  });

  it('reports a transient notice that repeats the copy under a role', async () => {
    const element = await mountProbe('announce-probe-notice');
    const root = element.shadowRoot!;
    await transition(element, 'offline');
    const reported = announcementFailures(
      'NoticeProbe', root, 'offline', PROBE_COPY.offline.title,
    ).join('\n');
    expect(reported).toMatch(/announced 2 time\(s\), not once/);
  });

  it('reports a channel that stays populated after ready', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<span class="surface-live-region surface-live-status" role="status">Still talking</span>' +
      '<span class="surface-live-region surface-live-alert" role="alert"></span>';
    const failures = announcementFailures('StuckProbe', root as unknown as ShadowRoot, 'ready');
    expect(failures.join('\n')).toMatch(/left the polite channel/);
  });

  it('reports an error announced politely instead of assertively', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<span class="surface-live-region surface-live-status" role="status" data-kind="error">Could not load</span>' +
      '<span class="surface-live-region surface-live-alert" role="alert"></span>';
    const failures = announcementFailures('MisroutedProbe', root as unknown as ShadowRoot, 'error');
    expect(failures.join('\n')).toMatch(/said nothing on the assertive channel/);
  });

  it('ignores a hidden live region, which announces nothing', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<span class="surface-live-region surface-live-status" role="status" data-kind="loading">Loading rows</span>' +
      '<span class="surface-live-region surface-live-alert" role="alert"></span>' +
      '<div role="status" hidden>Loading rows</div>';
    expect(
      announcementFailures('HiddenProbe', root as unknown as ShadowRoot, 'loading', 'Loading rows'),
    ).toEqual([]);
  });

  it('reports a channel-less surface that announces its state twice', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<div class="state" role="status">Loading rows</div>' +
      '<span class="notice" role="status">Loading rows</span>';
    const failures = legacyAnnouncementFailures(
      'LegacyProbe', root as unknown as ShadowRoot, 'loading', 'Loading rows',
    );
    expect(failures.join('\n')).toMatch(/announced 2 time\(s\), not once/);
  });

  // The other direction, and the reason the ten channel-less entries kept
  // their roles: de-roling a surface that has no channel to move the
  // announcement to makes the transition silent, not tidy.
  it('reports a channel-less surface that announces its state not at all', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div class="state">Loading rows</div>';
    const failures = legacyAnnouncementFailures(
      'MuteProbe', root as unknown as ShadowRoot, 'loading', 'Loading rows',
    );
    expect(failures.join('\n')).toMatch(/announced 0 time\(s\), not once/);
  });

  // The exemption, asserted rather than assumed: a live region carrying a
  // DIFFERENT fact is not a second announcement of the transition. Without
  // this case the rule could quietly harden into "one live region per
  // surface", which would delete a form's validation summary or an upload's
  // per-file status for no accessibility gain.
  it('leaves a live region carrying a different message alone', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<span class="surface-live-region surface-live-status" role="status" data-kind="loading">Loading rows</span>' +
      '<span class="surface-live-region surface-live-alert" role="alert"></span>' +
      '<p class="validation" role="alert">Enter a date before continuing</p>';
    expect(
      announcementFailures('OtherFactProbe', root as unknown as ShadowRoot, 'loading', 'Loading rows'),
    ).toEqual([]);
  });
});
