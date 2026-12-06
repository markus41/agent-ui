import { describe, it, expect, beforeEach } from 'vitest';
import { LitElement, type ReactiveController } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { OverlayController, activeElementInRoot, deepActiveElement } from './overlay-controller.js';
import '../components/menu/menu.js';
import type { Menu, MenuItem } from '../components/menu/menu.js';

/** A minimal controlled overlay, driving the controller the way `menu` does. */
@customElement('overlay-test-host')
class OverlayTestHost extends LitElement {
  @property({ type: Boolean }) accessor open = false;

  readonly overlay = new OverlayController(this, { isOpen: () => this.open });

  edges: (string | null)[] = [];

  protected override firstUpdated(): void {
    this.overlay.seed();
  }

  protected override updated(): void {
    this.edges.push(this.overlay.settle());
  }
}

async function mountHost(open: boolean): Promise<OverlayTestHost> {
  const el = document.createElement('overlay-test-host') as OverlayTestHost;
  el.open = open;
  document.body.append(el);
  await el.updateComplete;
  return el;
}

/** Counts how many update cycles a host actually runs. */
class UpdateCounter implements ReactiveController {
  count = 0;
  constructor(host: LitElement) {
    host.addController(this);
  }
  hostUpdated(): void {
    this.count += 1;
  }
}

/**
 * Waits until the host has genuinely stopped updating.
 *
 * A bare `await el.updateComplete` is NOT enough and silently defeats this
 * guard: an update scheduled DURING the update it is awaiting resolves that
 * promise to `false` and runs afterwards, so a counter read at that point
 * misses exactly the extra cycle being tested for. Lit resolves the promise to
 * `true` only when nothing further was scheduled.
 */
async function settled(el: LitElement): Promise<void> {
  let clean = await el.updateComplete;
  while (!clean) clean = await el.updateComplete;
}

describe('OverlayController', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('does NOT report an opening for an overlay that was already open when it mounted', async () => {
    // Nothing a person did put it there, and taking focus at page load is the
    // one thing an overlay must never do. `firstUpdated` runs before `updated`
    // in the same cycle, which is what makes the first cycle report nothing.
    const el = await mountHost(true);
    expect(el.edges).toEqual([null]);
  });

  it('reports each edge exactly once, and nothing on an unrelated re-render', async () => {
    const el = await mountHost(false);
    el.open = true;
    await el.updateComplete;
    el.open = false;
    await el.updateComplete;
    el.requestUpdate();
    await el.updateComplete;
    expect(el.edges).toEqual([null, 'opening', 'closing', null]);
  });

  it('answers isOpening BEFORE the edge is advanced, and settle is what advances it', async () => {
    // `willUpdate` needs the question answered without consuming the answer.
    const el = await mountHost(false);
    el.open = true;
    expect(el.overlay.isOpening).toBe(true);
    expect(el.overlay.isOpening).toBe(true);
    await el.updateComplete;
    expect(el.overlay.isOpening).toBe(false);
  });

  it('captures what held focus and hands it back on restore', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();

    const el = await mountHost(false);
    el.overlay.capture();
    expect(el.overlay.returnTarget).toBe(opener);

    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    elsewhere.focus();

    el.overlay.restore();
    expect(document.activeElement).toBe(opener);
    // Restoring consumes the target, so a second close cannot yank focus again.
    expect(el.overlay.returnTarget).toBeNull();
  });

  it('release forgets the target WITHOUT moving focus', async () => {
    // Tab out of a non-modal overlay: the browser owns that move, and
    // restoring the opener over its new target would yank a person back.
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();

    const el = await mountHost(false);
    el.overlay.capture();
    const next = document.createElement('button');
    document.body.append(next);
    next.focus();

    el.overlay.release();
    el.overlay.restore();
    expect(el.overlay.returnTarget).toBeNull();
    expect(document.activeElement).toBe(next);
  });

  it('drops the captured element when the host leaves the document', async () => {
    // An overlay removed while open would otherwise hold a reference to a
    // control that may itself have been torn down.
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();

    const el = await mountHost(false);
    el.overlay.capture();
    expect(el.overlay.returnTarget).toBe(opener);

    el.remove();
    expect(el.overlay.returnTarget).toBeNull();
  });

  it('probes through getRootNode by default, never document', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const el = await mountHost(false);
    expect(activeElementInRoot(el)).toBe(opener);
  });

  it('the deep probe walks nested shadow roots to the actual focused control', async () => {
    // `document.activeElement` stops at a shadow host, so a control inside
    // another component would restore to that component instead.
    const outer = document.createElement('div');
    document.body.append(outer);
    const root = outer.attachShadow({ mode: 'open' });
    const inner = document.createElement('button');
    root.append(inner);
    inner.focus();

    const el = await mountHost(false);
    expect(deepActiveElement(el)).toBe(inner);
  });
});

describe('OverlayController inside aui-menu', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  const ITEMS: MenuItem[] = [
    { id: 'rename', label: 'Rename' },
    { id: 'export', label: 'Export as CSV' },
  ];

  it('adds NO extra update cycle to its host across an open/close cycle', async () => {
    // Issue #96 is state transitions announcing twice, and `SurfaceElement`
    // mounts a live region driven off the update cycle. Moving the open-edge
    // bookkeeping behind a controller that called `requestUpdate()` would raise
    // the update COUNT, which is precisely how a behaviour-preserving refactor
    // turns into a duplicate announcement. One property change must remain one
    // update.
    const el = document.createElement('aui-menu') as Menu;
    Object.assign(el, { items: ITEMS, open: false });
    document.body.append(el);
    await el.updateComplete;

    const counter = new UpdateCounter(el);

    el.open = true;
    await settled(el);
    expect(counter.count).toBe(1);

    el.open = false;
    await settled(el);
    expect(counter.count).toBe(2);
  });

  it('leaves the live region silent while only `open` changes', async () => {
    // The state never leaves `ready` across an open/close cycle, so there is
    // no transition to announce and the region must stay empty.
    const el = document.createElement('aui-menu') as Menu;
    Object.assign(el, { items: ITEMS, open: false });
    document.body.append(el);
    await el.updateComplete;

    for (const open of [true, false, true]) {
      el.open = open;
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('.surface-live-region')?.textContent).toBe('');
    }
  });
});
