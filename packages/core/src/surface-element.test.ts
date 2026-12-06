import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { html, nothing, type TemplateResult } from 'lit';
import { clearLocaleContext, setLocaleContext, type MessageRequest } from './localization.js';
import {
  renderArrivingLayout,
  SurfaceElement,
  type SurfaceStateCopy,
} from './surface-element.js';
import { stateStyles } from './state-styles.js';
import { REQUIRED_STATES, type SurfaceState } from './states.js';

/**
 * Throwaway subclasses, defined here rather than borrowed from `components/`.
 *
 * A test that mounted a real component would prove that component still works,
 * not that the base class does — and it could not be written before the
 * retrofit, which is deliberately a separate change. These probes are the
 * smallest thing that can extend the base: one line of ready markup each.
 */
const PROBE_COPY = {
  loading: { title: 'Working out the figure' },
  streaming: {
    title: 'The figure is still settling',
    detail: 'It stops moving once every source has reported.',
  },
  empty: {
    title: 'Nothing to measure yet',
    detail: 'No activity in this period.',
    action: 'Widen the period',
  },
  error: {
    title: 'Could not work out the figure',
    detail: 'One of the sources did not answer.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last known figure',
    detail: 'The connection dropped, so this may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Figure' },
} as const satisfies SurfaceStateCopy;

class ProbeSurface extends SurfaceElement {
  static override stateCopy: SurfaceStateCopy = PROBE_COPY;

  protected override renderReady(): TemplateResult {
    return html`<p class="ready-body" part="root">The figure is 42</p>`;
  }
}
customElements.define('probe-surface', ProbeSurface);

/** Copy with no `detail` and no `action` on most states — the minimum a state may carry. */
const BARE_COPY = {
  loading: { title: 'Loading' },
  streaming: { title: 'Receiving' },
  empty: { title: 'Nothing here yet', action: 'Add something' },
  error: { title: 'Could not load the figure' },
  offline: { title: 'Disconnected' },
  ready: { title: 'Figure' },
} as const satisfies SurfaceStateCopy;

class BareSurface extends SurfaceElement {
  static override stateCopy: SurfaceStateCopy = BARE_COPY;

  protected override renderReady(): TemplateResult {
    return html`<p class="ready-body">bare</p>`;
  }
}
customElements.define('probe-bare-surface', BareSurface);

/**
 * The escape hatch the retrofit needs: a component that shows its body AND a
 * state block at once. StatTile keeps the last known figure under `offline`,
 * because a stale number with a clear warning beats an empty tile that reads
 * as zero. Such a component overrides `render()` and composes the base's
 * `renderStateBlock()` in itself.
 */
class OverlaySurface extends SurfaceElement {
  static override stateCopy: SurfaceStateCopy = PROBE_COPY;

  protected override renderReady(): TemplateResult {
    return html`<p class="ready-body">42</p>`;
  }

  override render(): TemplateResult {
    // The wrapper element is load-bearing under happy-dom, not decoration: a
    // Lit template that OPENS with a binding starts its markup with lit-html's
    // `<?>` node marker, and happy-dom's parser escapes that bogus comment into
    // the text `&lt;?&gt;` instead of turning it into a comment node, so the
    // whole template renders as inert text. Every real component opens with a
    // root element anyway; this probe does the same rather than testing a shape
    // no component uses.
    return this.renderSurface(html`<div class="root">
      ${this.renderReady()}${this.state === 'ready' ? nothing : this.renderStateBlock()}
    </div>`);
  }
}
customElements.define('probe-overlay-surface', OverlaySurface);

async function mount(tag = 'probe-surface', state?: string): Promise<SurfaceElement> {
  const el = document.createElement(tag) as SurfaceElement;
  if (state !== undefined) el.setAttribute('state', state);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: SurfaceElement, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

function stateBlock(el: SurfaceElement): Element | null {
  return el.shadowRoot?.querySelector('.state') ?? null;
}

function statusRegion(el: SurfaceElement): Element | null {
  return el.shadowRoot?.querySelector('.surface-live-status') ?? null;
}

function alertRegion(el: SurfaceElement): Element | null {
  return el.shadowRoot?.querySelector('.surface-live-alert') ?? null;
}

async function transition(el: SurfaceElement, state: string): Promise<void> {
  el.setAttribute('state', state);
  await el.updateComplete;
  await el.updateComplete;
}

afterEach(() => clearLocaleContext(document));

describe('SurfaceElement — the five designed states', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it.each(REQUIRED_STATES)('renders this component"s copy for %s', async (state) => {
    const el = await mount('probe-surface', state);
    const block = stateBlock(el);
    expect(block, `no state block rendered for "${state}"`).not.toBeNull();
    expect(block?.getAttribute('part')).toBe('state');
    expect(block?.getAttribute('data-kind')).toBe(state);
    expect(text(el, '.state-title')).toBe(PROBE_COPY[state].title);
    // U-018 (#96): the visible block is plain content. The channels own the
    // announcement, so a role here would say everything twice.
    expect(block?.hasAttribute('role')).toBe(false);
  });

  it('renders detail and action when the copy carries them', async () => {
    const el = await mount('probe-surface', 'empty');
    expect(text(el, '.state-detail')).toBe('No activity in this period.');
    expect(text(el, '.state-action')).toBe('Widen the period');
  });

  it('omits detail and action when the copy does not carry them', async () => {
    const el = await mount('probe-bare-surface', 'loading');
    expect(text(el, '.state-title')).toBe('Loading');
    expect(stateBlock(el)?.querySelector('.state-detail')).toBeNull();
    expect(stateBlock(el)?.querySelector('.state-action')).toBeNull();
  });

  it('resolves every state-copy field through stable component and state message keys', async () => {
    const requests: MessageRequest[] = [];
    setLocaleContext(document, {
      locale: 'fr-FR',
      messages: (request) => {
        requests.push(request);
        return `translated:${request.id}`;
      },
    });

    const el = await mount('probe-surface', 'empty');
    expect(text(el, '.state-title')).toBe('translated:probe-surface.state.empty.title');
    expect(text(el, '.state-detail')).toBe('translated:probe-surface.state.empty.detail');
    expect(text(el, '.state-action')).toBe('translated:probe-surface.state.empty.action');
    expect(requests).toEqual([
      {
        id: 'probe-surface.state.empty.title',
        defaultMessage: 'Nothing to measure yet',
        values: {},
        locale: 'fr-FR',
      },
      {
        id: 'probe-surface.state.empty.detail',
        defaultMessage: 'No activity in this period.',
        values: {},
        locale: 'fr-FR',
      },
      {
        id: 'probe-surface.state.empty.action',
        defaultMessage: 'Widen the period',
        values: {},
        locale: 'fr-FR',
      },
    ]);
  });

  it('keeps the exact English copy when the message provider cannot translate it', async () => {
    setLocaleContext(document, {
      locale: 'fr-FR',
      messages: () => {
        throw new Error('catalog unavailable');
      },
    });

    const el = await mount('probe-surface', 'error');
    expect(text(el, '.state-title')).toBe(PROBE_COPY.error.title);
    expect(text(el, '.state-detail')).toBe(PROBE_COPY.error.detail);
    expect(text(el, '.state-action')).toBe(PROBE_COPY.error.action);
  });

  it('rerenders state copy when the nearest locale provider changes', async () => {
    const el = await mount('probe-surface', 'loading');
    expect(text(el, '.state-title')).toBe(PROBE_COPY.loading.title);

    setLocaleContext(document, {
      locale: 'de-DE',
      messages: ({ id }) => `translated:${id}`,
    });
    await el.updateComplete;

    expect(text(el, '.state-title')).toBe('translated:probe-surface.state.loading.title');
  });
});

describe('SurfaceElement — the unknown-state fallback', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // The behaviour every component hand-rolled and this class now owns: a
  // surface driven by a model will be handed a state nobody designed, and the
  // honest answer is a readable error, never an unlabelled blank frame.
  it.each(['Loading', 'pending', 'ready ', '', 'toString', 'constructor'])(
    'renders the ERROR copy, not a blank, for the unrecognised state %j',
    async (state) => {
      const el = await mount('probe-surface', state);
      const block = stateBlock(el);
      expect(block, `an unrecognised state rendered nothing at all: ${state}`).not.toBeNull();
      expect(block?.getAttribute('data-kind')).toBe('error');
      expect(text(el, '.state-title')).toBe(PROBE_COPY.error.title);
      // Not the ready view either — an unknown state must not fall through to
      // the component's own markup with no data behind it.
      expect(el.shadowRoot?.querySelector('.ready-body')).toBeNull();
    },
  );

  it('does not treat an inherited Object property as a designed state', async () => {
    const el = await mount('probe-surface', 'valueOf');
    expect(stateBlock(el)?.getAttribute('data-kind')).toBe('error');
  });
});

describe('SurfaceElement — the ready state', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders the subclass"s ready view without exposing the state contract', async () => {
    const el = await mount('probe-surface', 'ready');
    expect(text(el, '.ready-body')).toBe('The figure is 42');
    expect(stateBlock(el)).toBeNull();
    const status = statusRegion(el);
    const alert = alertRegion(el);
    expect(el.shadowRoot?.querySelectorAll('.surface-live-region')).toHaveLength(2);
    expect(status?.textContent).toBe('');
    expect(alert?.textContent).toBe('');
    expect(status?.hasAttribute('hidden')).toBe(false);
    expect(alert?.hasAttribute('hidden')).toBe(false);
    expect(status?.getAttribute('aria-hidden')).toBeNull();
    expect(alert?.getAttribute('aria-hidden')).toBeNull();
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.getAttribute('aria-live')).toBe('assertive');
    expect(status?.hasAttribute('data-kind')).toBe(false);
    expect(alert?.hasAttribute('data-kind')).toBe(false);
  });

  it('is ready by default, with no state given at all', async () => {
    const el = await mount('probe-surface');
    expect(text(el, '.ready-body')).toBe('The figure is 42');
    expect(stateBlock(el)).toBeNull();
  });

  it('does not render the ready view while a designed state is showing', async () => {
    const el = await mount('probe-surface', 'loading');
    expect(el.shadowRoot?.querySelector('.ready-body')).toBeNull();
  });

  // The seam the retrofit needs: `renderStateBlock()` with no argument
  // resolves the same kind `render()` would, so a component that shows its
  // body and a state block together does not have to re-derive the fallback.
  it('lets a subclass compose the state block alongside its own body', async () => {
    const el = await mount('probe-overlay-surface', 'offline');
    expect(text(el, '.ready-body')).toBe('42');
    expect(stateBlock(el)?.getAttribute('data-kind')).toBe('offline');
    expect(text(el, '.state-title')).toBe(PROBE_COPY.offline.title);
  });

  it('applies the unknown-state fallback to a no-argument renderStateBlock() too', async () => {
    const el = await mount('probe-overlay-surface', 'not-a-state');
    expect(stateBlock(el)?.getAttribute('data-kind')).toBe('error');
    // The visible block carries no role at all (U-018); the persistent
    // channels stay silent for INITIAL content — they announce transitions
    // only — so an initial unknown state is ordinary page content.
    expect(stateBlock(el)?.hasAttribute('role')).toBe(false);
    expect(statusRegion(el)?.textContent).toBe('');
    expect(alertRegion(el)?.textContent).toBe('');
  });

  it('swaps between the two views as the state changes', async () => {
    const el = await mount('probe-surface', 'loading');
    expect(stateBlock(el)).not.toBeNull();
    el.state = 'ready';
    await el.updateComplete;
    expect(stateBlock(el)).toBeNull();
    expect(text(el, '.ready-body')).toBe('The figure is 42');
  });

  it('keeps fixed live-region nodes while ready -> loading -> error -> ready changes channels', async () => {
    const el = await mount('probe-surface', 'ready');
    const status = statusRegion(el);
    const alert = alertRegion(el);
    expect(status?.textContent).toBe('');
    expect(alert?.textContent).toBe('');

    await transition(el, 'loading');
    expect(statusRegion(el)).toBe(status);
    expect(alertRegion(el)).toBe(alert);
    expect(el.shadowRoot?.querySelectorAll('.surface-live-region')).toHaveLength(2);
    expect(status?.getAttribute('data-kind')).toBe('loading');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.textContent?.trim()).toBe(PROBE_COPY.loading.title);
    expect(alert?.textContent).toBe('');
    expect(alert?.hasAttribute('data-kind')).toBe(false);

    await transition(el, 'error');
    expect(statusRegion(el)).toBe(status);
    expect(alertRegion(el)).toBe(alert);
    expect(status?.textContent).toBe('');
    expect(status?.hasAttribute('data-kind')).toBe(false);
    expect(alert?.getAttribute('data-kind')).toBe('error');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.getAttribute('aria-live')).toBe('assertive');
    expect(alert?.textContent?.trim()).toBe(
      `${PROBE_COPY.error.title} ${PROBE_COPY.error.detail} ${PROBE_COPY.error.action}`,
    );
    expect(el.shadowRoot?.querySelector('.ready-body')).toBeNull();

    await transition(el, 'ready');
    expect(statusRegion(el)).toBe(status);
    expect(alertRegion(el)).toBe(alert);
    expect(status?.textContent).toBe('');
    expect(alert?.textContent).toBe('');
    expect(status?.hasAttribute('data-kind')).toBe(false);
    expect(alert?.hasAttribute('data-kind')).toBe(false);
  });

  it('delegates announcements without replaying an old transition when ownership returns', async () => {
    const el = await mount('probe-surface', 'ready');
    el.liveRegionMode = 'delegated';
    await el.updateComplete;
    expect(el.getAttribute('live-region-mode')).toBe('delegated');
    expect(el.shadowRoot?.querySelectorAll('.surface-live-region')).toHaveLength(0);

    await transition(el, 'loading');
    expect(stateBlock(el)?.getAttribute('data-kind')).toBe('loading');
    expect(el.shadowRoot?.querySelector('[role="status"], [role="alert"], [aria-live]')).toBeNull();

    el.liveRegionMode = 'standalone';
    await el.updateComplete;
    expect(statusRegion(el)?.textContent).toBe('');
    expect(alertRegion(el)?.textContent).toBe('');

    await transition(el, 'error');
    expect(statusRegion(el)?.textContent).toBe('');
    expect(alertRegion(el)?.textContent?.trim()).toContain(PROBE_COPY.error.title);
  });

  it('inherits host ownership from a composed ancestor', async () => {
    const host = document.createElement('section');
    host.dataset['auiLiveRegionOwner'] = 'host';
    const el = document.createElement('probe-surface') as SurfaceElement;
    host.append(el);
    document.body.append(host);
    await el.updateComplete;

    await transition(el, 'streaming');
    expect(el.shadowRoot?.querySelectorAll('.surface-live-region')).toHaveLength(0);
    expect(stateBlock(el)?.getAttribute('data-kind')).toBe('streaming');
  });

  it('does not populate the live region from an initial non-ready state', async () => {
    const el = await mount('probe-surface', 'loading');
    expect(stateBlock(el)?.textContent).toContain(PROBE_COPY.loading.title);
    expect(statusRegion(el)?.textContent).toBe('');
    expect(alertRegion(el)?.textContent).toBe('');
  });

  it('keeps the primitive when a subclass owns render()', async () => {
    const el = await mount('probe-overlay-surface', 'ready');
    const status = statusRegion(el);
    const alert = alertRegion(el);
    expect(el.shadowRoot?.querySelectorAll('.surface-live-region')).toHaveLength(2);
    expect(status?.textContent).toBe('');
    expect(alert?.textContent).toBe('');

    await transition(el, 'offline');
    expect(statusRegion(el)).toBe(status);
    expect(alertRegion(el)).toBe(alert);
    expect(status?.textContent).toContain(PROBE_COPY.offline.title);
    expect(alert?.textContent).toBe('');
  });
});

describe('SurfaceElement — what assistive technology is told', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('interrupts with role="alert" only after an error transition', async () => {
    const el = await mount('probe-surface', 'ready');
    await transition(el, 'error');
    expect(alertRegion(el)?.getAttribute('role')).toBe('alert');
    expect(alertRegion(el)?.textContent).toContain(PROBE_COPY.error.title);
    expect(statusRegion(el)?.textContent).toBe('');
    // U-018 (#96): the assertive channel is the ONLY announcement. The visible
    // error block is de-roled, so the error is heard once, not twice.
    expect(stateBlock(el)?.hasAttribute('role')).toBe(false);
    expect(
      el.shadowRoot?.querySelectorAll('[role="status"],[role="alert"]'),
    ).toHaveLength(2);
  });

  it.each(['loading', 'streaming', 'empty', 'offline'])(
    'announces %s politely, with role="status"',
    async (state) => {
      const el = await mount('probe-surface', 'ready');
      await transition(el, state);
      expect(statusRegion(el)?.getAttribute('role')).toBe('status');
      expect(statusRegion(el)?.textContent).toContain(PROBE_COPY[state as keyof typeof PROBE_COPY].title);
      expect(alertRegion(el)?.textContent).toBe('');
      // U-018 (#96): the visible block is de-roled, so the only two live
      // regions in the tree are the two channels — one of which is empty.
      expect(stateBlock(el)?.hasAttribute('role')).toBe(false);
      expect(
        el.shadowRoot?.querySelectorAll('[role="status"],[role="alert"]'),
      ).toHaveLength(2);
    },
  );

  it('gives the unknown-state fallback the error role, not the polite one', async () => {
    const el = await mount('probe-surface', 'ready');
    await transition(el, 'not-a-state');
    expect(alertRegion(el)?.getAttribute('role')).toBe('alert');
    expect(statusRegion(el)?.textContent).toBe('');
  });
});

describe('SurfaceElement — state reflects to the host attribute', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // `:host([state='loading'])` is how this library's stylesheets style a
  // surface by its state. That selector matches the HOST attribute, so a
  // property set from JavaScript that never reaches the attribute leaves every
  // such rule silently dead.
  it('writes a property set in JavaScript back to the attribute', async () => {
    const el = await mount('probe-surface');
    el.state = 'loading';
    await el.updateComplete;
    expect(el.getAttribute('state')).toBe('loading');
    expect(el.matches("[state='loading']")).toBe(true);
  });

  it('keeps the attribute in step across a second change', async () => {
    const el = await mount('probe-surface');
    el.state = 'offline';
    await el.updateComplete;
    el.state = 'ready';
    await el.updateComplete;
    expect(el.getAttribute('state')).toBe('ready');
  });

  it('still takes the state from an attribute set by the host', async () => {
    const el = await mount('probe-surface', 'streaming');
    expect(el.state).toBe('streaming');
  });
});

describe('SurfaceElement — the voice rules still bite', () => {
  it('rejects a subclass whose error copy apologises', () => {
    class ApologeticSurface extends SurfaceElement {
      static override stateCopy: SurfaceStateCopy = {
        ...PROBE_COPY,
        error: { title: 'Sorry, we could not work out the figure', action: 'Retry' },
      };

      protected override renderReady(): TemplateResult {
        return html`<p>never reached</p>`;
      }
    }
    customElements.define('probe-apologetic', ApologeticSurface);
    expect(() => new ApologeticSurface()).toThrow(/apolog/i);
  });

  it('rejects a subclass whose error copy is vague', () => {
    class VagueSurface extends SurfaceElement {
      static override stateCopy: SurfaceStateCopy = {
        ...PROBE_COPY,
        error: { title: 'An error occurred', action: 'Retry' },
      };

      protected override renderReady(): TemplateResult {
        return html`<p>never reached</p>`;
      }
    }
    customElements.define('probe-vague', VagueSurface);
    expect(() => new VagueSurface()).toThrow(/vague/i);
  });

  it('rejects a subclass whose empty state offers no way out', () => {
    class VoidSurface extends SurfaceElement {
      static override stateCopy: SurfaceStateCopy = {
        ...PROBE_COPY,
        empty: { title: 'Nothing to measure yet' },
      };

      protected override renderReady(): TemplateResult {
        return html`<p>never reached</p>`;
      }
    }
    customElements.define('probe-void', VoidSurface);
    expect(() => new VoidSurface()).toThrow(/action/i);
  });

  it('rejects a subclass that declares no copy of its own', () => {
    class ForgetfulSurface extends SurfaceElement {
      protected override renderReady(): TemplateResult {
        return html`<p>never reached</p>`;
      }
    }
    customElements.define('probe-forgetful', ForgetfulSurface);
    expect(() => new ForgetfulSurface()).toThrow(/stateCopy/);
  });

  it('rejects a subclass that inherits another component"s words instead of writing its own', () => {
    // Inheriting renders perfectly and ships the wrong voice, so `Object.hasOwn`
    // — not a truthiness test on the inherited value — is what catches it.
    class BorrowedSurface extends ProbeSurface {}
    customElements.define('probe-borrowed', BorrowedSurface);
    expect(() => new BorrowedSurface()).toThrow(/stateCopy/);
  });

  it('accepts copy that names what happened and what to do', () => {
    expect(() => new ProbeSurface()).not.toThrow();
  });
});


/**
 * The two hooks a component uses to keep content on screen, and the silhouette
 * hook. Separate probes rather than options on `ProbeSurface`, so each test
 * reads as one claim about one hook.
 */
class SilhouetteSurface extends SurfaceElement {
  static override stateCopy: SurfaceStateCopy = PROBE_COPY;

  protected override renderReady(): TemplateResult {
    return html`<p class="ready-body">42</p>`;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span>`;
  }
}
customElements.define('probe-silhouette-surface', SilhouetteSurface);

class LiveSurface extends SurfaceElement {
  static override stateCopy: SurfaceStateCopy = PROBE_COPY;

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    return html`<p class="ready-body">42</p>`;
  }

  protected override renderStreaming(): TemplateResult {
    return html`<div class="root">${this.renderReady()}${this.renderStateBlock('streaming')}</div>`;
  }
}
customElements.define('probe-live-surface', LiveSurface);

/**
 * A component whose box IS its children's box: it keeps that box in both
 * arrival states and lays the state over it (`renderArrivingLayout`).
 */
class ArrivingSurface extends SurfaceElement {
  static override stateCopy: SurfaceStateCopy = PROBE_COPY;

  protected override renderReady(): TemplateResult {
    return html`<p class="ready-body">42</p>`;
  }

  protected override renderStateView(kind: SurfaceState): TemplateResult {
    if (kind === 'loading' || kind === 'streaming') {
      return renderArrivingLayout(kind, this.renderReady(), this.renderStateBlock(kind));
    }
    return super.renderStateView(kind);
  }
}
customElements.define('probe-arriving-surface', ArrivingSurface);

/**
 * A component that opts into the reserved-size contract: the base class, not
 * the subclass, composes the arrival states over the ready render.
 */
class ReservedSurface extends SurfaceElement {
  static override stateCopy: SurfaceStateCopy = PROBE_COPY;

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    return html`<p class="ready-body">42</p>`;
  }
}
customElements.define('probe-reserved-surface', ReservedSurface);

describe('SurfaceElement — the state design language hooks', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('keeps the ready box in both arrival states and lays the state over it', async () => {
    // The whole point is that nothing below this surface moves: `loading` and
    // `streaming` both render the ready layout in flow, so the box is ready's
    // box and the state block is taken out of flow by `.state-keep` in
    // state-styles.css. jsdom has no layout engine, so what is asserted here is
    // the STRUCTURE that makes that true; the pixels are
    // tools/visual/geometry-stability.spec.ts's job.
    for (const kind of ['loading', 'streaming'] as const) {
      const el = await mount('probe-arriving-surface', kind);
      const keep = el.shadowRoot!.querySelector('.state-keep')!;
      expect(keep, `${kind} renders no .state-keep wrapper`).not.toBeNull();
      expect(keep.getAttribute('data-kind')).toBe(kind);
      const content = keep.querySelector('.state-keep-content')!;
      expect(content.querySelector('.ready-body')?.textContent).toBe('42');
      expect(stateBlock(el)?.getAttribute('data-kind')).toBe(kind);
    }
  });

  it('hides the kept content from readers and from the tab order while loading only', async () => {
    // While `loading` the kept layout is a SPACER: invisible, and last
    // render's data. A reader who could still reach it by tab or by cursor
    // would be reading it as if it were this render's. `streaming` marks
    // nothing, because what is on screen there is real and current.
    const loading = await mount('probe-arriving-surface', 'loading');
    const loadingContent = loading.shadowRoot!.querySelector('.state-keep-content')!;
    expect(loadingContent.getAttribute('aria-hidden')).toBe('true');
    expect(loadingContent.hasAttribute('inert')).toBe(true);

    const streaming = await mount('probe-arriving-surface', 'streaming');
    const streamingContent = streaming.shadowRoot!.querySelector('.state-keep-content')!;
    expect(streamingContent.getAttribute('aria-hidden')).toBeNull();
    expect(streamingContent.hasAttribute('inert')).toBe(false);
  });

  it('draws the default one-line silhouette while loading, and no glyph', async () => {
    const el = await mount('probe-surface', 'loading');
    const block = stateBlock(el)!;
    // ONE bar, not three. The component that has not overridden
    // `renderLoading()` is the one nobody has sized, so the default has to be
    // the smallest honest placeholder: three lines put ~52px of silhouette
    // where the pre-state-language block had a one-line title, and every
    // unsized component grew by ~40px the moment it started loading.
    expect(block.querySelectorAll('.sk-line')).toHaveLength(1);
    // The lead slot is the skeleton, not the glyph: a mark on top of a
    // placeholder is two things saying "not yet".
    expect(block.querySelector('.state-skeleton')).not.toBeNull();
    expect(block.querySelector('svg')).toBeNull();
  });

  it('lets a subclass replace the silhouette with the shape of its own layout', async () => {
    const el = await mount('probe-silhouette-surface', 'loading');
    const block = stateBlock(el)!;
    // The shape, not the count, is what the override buys: the round lead the
    // default has no way to know about.
    expect(block.querySelector('.sk-circle')).not.toBeNull();
    expect(block.querySelector('.sk-row')).not.toBeNull();
    expect(block.querySelectorAll('.sk-line')).toHaveLength(1);
  });

  it('draws the live indicator while streaming and the stale marker while offline', async () => {
    const streaming = await mount('probe-surface', 'streaming');
    expect(streaming.shadowRoot?.querySelectorAll('.state-dots i')).toHaveLength(3);

    const offline = await mount('probe-surface', 'offline');
    expect(offline.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
    // The marker is always in the DOM and hidden elsewhere — a trailing `${…}`
    // binding is the one template position happy-dom mis-parses — so "offline
    // alone" is a claim worth pinning.
    expect(streaming.shadowRoot?.querySelector('.state-stale:not([hidden])')).toBeNull();
  });

  it('gives empty, error and offline a glyph the copy does not have to describe', async () => {
    for (const state of ['empty', 'error', 'offline'] as const) {
      const el = await mount('probe-surface', state);
      const glyph = el.shadowRoot?.querySelector('[part~="state-glyph"]');
      expect(glyph, `${state} drew no glyph`).not.toBeNull();
      // Decoration: the copy beside it already says this in words.
      expect(glyph?.getAttribute('aria-hidden')).toBe('true');
      expect(glyph?.querySelector('svg')).not.toBeNull();
    }
  });

  it('shows the notice alone under streaming and offline by default', async () => {
    for (const state of ['streaming', 'offline'] as const) {
      const el = await mount('probe-surface', state);
      expect(text(el, '.ready-body'), `${state} kept the body without being asked`).toBe('');
      expect(stateBlock(el)).not.toBeNull();
    }
  });

  it('keeps the body beside the marker when the subclass opts in', async () => {
    // A stale figure with a clear warning beats an empty tile that reads as
    // zero — the reason `keepsContentWhenOffline` exists at all.
    const el = await mount('probe-live-surface', 'offline');
    expect(text(el, '.ready-body')).toBe('42');
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('lets renderStreaming compose the content that already arrived', async () => {
    const el = await mount('probe-live-surface', 'streaming');
    expect(text(el, '.ready-body')).toBe('42');
    expect(el.shadowRoot?.querySelectorAll('.state-dots i')).toHaveLength(3);
  });
});

/**
 * The reserved-size contract (`reservesReadyBox`; docs/components/states.md,
 * "Reserved size"). jsdom lays nothing out, so what is pinned here is the
 * STRUCTURE and the STYLESHEET that make the box the ready box in a browser;
 * the pixels are tools/visual/geometry-stability.spec.ts's job.
 */
describe('SurfaceElement — the reserved-size contract', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is off by default: an unsized component shows the one-line silhouette in a block of its own', async () => {
    const loading = await mount('probe-surface', 'loading');
    expect(loading.shadowRoot?.querySelector('.state-keep')).toBeNull();
    expect(text(loading, '.ready-body')).toBe('');
    expect(stateBlock(loading)?.querySelectorAll('.sk-line')).toHaveLength(1);

    const streaming = await mount('probe-surface', 'streaming');
    expect(streaming.shadowRoot?.querySelector('.state-keep')).toBeNull();
    expect(text(streaming, '.ready-body')).toBe('');
  });

  it('lays both arrival states over the ready render once a component opts in', async () => {
    for (const kind of ['loading', 'streaming'] as const) {
      const el = await mount('probe-reserved-surface', kind);
      const keep = el.shadowRoot!.querySelector('.state-keep')!;
      expect(keep, `${kind} renders no .state-keep wrapper`).not.toBeNull();
      expect(keep.getAttribute('data-kind')).toBe(kind);
      // The reserved form, which is what sizes the streaming notice to a
      // 16px mark rather than to a sentence.
      expect(keep.classList.contains('state-reserved')).toBe(true);
      // The ready render is the spacer, in flow, and the block is its sibling
      // inside the wrapper -- `.state-keep > .state` is the selector the
      // stylesheet takes the block out of flow with.
      expect(keep.querySelector('.state-keep-content .ready-body')?.textContent).toBe('42');
      const block = stateBlock(el)!;
      expect(block.getAttribute('data-kind')).toBe(kind);
      expect(block.parentElement).toBe(keep);
    }
  });

  it('keeps the spacer unreadable while loading and readable while streaming', async () => {
    const loading = await mount('probe-reserved-surface', 'loading');
    const spacer = loading.shadowRoot!.querySelector('.state-keep-content')!;
    expect(spacer.getAttribute('aria-hidden')).toBe('true');
    expect(spacer.hasAttribute('inert')).toBe(true);
    expect(stateBlock(loading)?.querySelectorAll('.sk-line')).toHaveLength(1);

    const streaming = await mount('probe-reserved-surface', 'streaming');
    const content = streaming.shadowRoot!.querySelector('.state-keep-content')!;
    expect(content.getAttribute('aria-hidden')).toBeNull();
    expect(content.hasAttribute('inert')).toBe(false);
    // The live indicator still shows; the words stay for the accessible name.
    expect(streaming.shadowRoot?.querySelectorAll('.state-dots i')).toHaveLength(3);
    expect(text(streaming, '.state-title')).not.toBe('');
  });

  it('leaves the three destination states alone', async () => {
    // `empty`, `error` and `offline` are destinations, not placeholders: they
    // render their own content, and `offline` answers to
    // `keepsContentWhenOffline`, not to this contract.
    for (const state of ['empty', 'error', 'offline'] as const) {
      const el = await mount('probe-reserved-surface', state);
      expect(el.shadowRoot?.querySelector('.state-keep'), `${state} kept the box`).toBeNull();
      expect(text(el, '.ready-body'), `${state} kept the body`).toBe('');
      expect(stateBlock(el)?.getAttribute('data-kind')).toBe(state);
    }
  });

  it('is what the shared stylesheet sizes: the host is the containing block and the block is out of flow', () => {
    const sheet = stateStyles.cssText;
    // The host becomes the containing block for exactly the two arrival
    // states, at `:host`'s own specificity so a component that positions its
    // host for its own reasons keeps its rule by cascade order.
    expect(sheet).toMatch(
      /:host\(:where\(\[state='loading'\], \[state='streaming'\]\)\)\s*\{\s*position: relative;/,
    );
    // Neither arrival state contributes height: the silhouette fills the box
    // and the notice is pinned inside it.
    expect(sheet).toMatch(/\.state-keep > \.state\[data-kind='loading'\]\s*\{[^}]*position: absolute;[^}]*inset: 0;/);
    expect(sheet).toMatch(/\.state-keep > \.state\[data-kind='streaming'\]\s*\{[^}]*position: absolute;/);
    // The reserved notice is the compact mark alone, centred on the block axis.
    expect(sheet).toMatch(/\.state-reserved > \.state\[data-kind='streaming'\]\s*\{[^}]*margin-block: auto;/);
    expect(sheet).toMatch(/\.state-reserved > \.state\[data-kind='streaming'\] \.state-text\s*\{[^}]*clip-path: inset\(50%\);/);
  });
});

describe('SurfaceElement — the state action', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders the action as a real button, not a word', async () => {
    const el = await mount('probe-surface', 'empty');
    const action = el.shadowRoot?.querySelector('.state-action') as HTMLButtonElement | null;
    expect(action?.tagName).toBe('BUTTON');
    // Never a submit: a state block inside a form would otherwise post it.
    expect(action?.getAttribute('type')).toBe('button');
    expect(action?.getAttribute('part')).toBe('state-action');
    expect(action?.textContent).toBe(PROBE_COPY.empty.action);
  });

  it('reports aui-state-action across the shadow boundary, and does not act', async () => {
    const el = await mount('probe-surface', 'error');
    const seen: CustomEvent[] = [];
    // On the document, not the host: composed + bubbling is the contract, and a
    // host listener would pass even if the event never left the shadow root.
    document.addEventListener('aui-state-action', (event) => seen.push(event as CustomEvent));
    (el.shadowRoot?.querySelector('.state-action') as HTMLButtonElement).click();
    await el.updateComplete;

    expect(seen).toHaveLength(1);
    expect(seen[0]?.bubbles).toBe(true);
    expect(seen[0]?.composed).toBe(true);
    expect(seen[0]?.detail).toEqual({ state: 'error', action: PROBE_COPY.error.action });
    // It reports; it does not act. The surface is still in error.
    expect(el.getAttribute('state')).toBe('error');
    expect(stateBlock(el)?.getAttribute('data-kind')).toBe('error');
  });

  it('renders no action at all when the copy carries none', async () => {
    const el = await mount('probe-bare-surface', 'error');
    expect(stateBlock(el)?.querySelector('.state-action')).toBeNull();
  });
});

describe('SurfaceElement — the shared stylesheet', () => {
  const sheet = stateStyles.cssText;

  it('switches every animation off under reduced motion', () => {
    // The token layer flattens --aui-dur-* to 0ms under reduced motion, which
    // a transition obeys and an @keyframes animation does not: the animation
    // keeps running at zero duration. Each one is therefore named explicitly.
    const names = [...sheet.matchAll(/@keyframes\s+([a-z0-9-]+)/g)].map((match) => match[1]);
    expect(names.length).toBeGreaterThan(0);
    const reduced = sheet.slice(sheet.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('.state[data-kind]');
    expect(reduced).toContain('.state-dots i');
    expect(reduced).toContain('.sk-line');
    expect([...reduced.matchAll(/animation:\s*none/g)]).not.toHaveLength(0);
  });

  it('takes every duration and easing from a motion token, with the contract fallback', () => {
    for (const declaration of sheet.match(/\b(?:animation|transition)[^;]*/g) ?? []) {
      // `animation: none` is the reduced-motion switch-off, which names no
      // duration to take from a token.
      if (/:\s*none\s*$/.test(declaration)) continue;
      expect(declaration, declaration).toMatch(/var\(--aui-(?:dur|ease)-[a-z]+, [^)]/);
    }
  });
});
