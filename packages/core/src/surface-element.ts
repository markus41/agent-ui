import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
// The bare specifier, not './dev-warnings.js': the switch has to be ONE object
// at runtime, and only the package root survives the per-component bundling as
// a shared module. See the note in index.ts.
import { devWarningsEnabled, warnDev } from '@ahling_dev/agent-ui-core';
import { formatMessage, getLocaleContext, subscribeLocaleContext } from './localization.js';
import { assertStateCopy, type StateCopy, type SurfaceState } from './states.js';

/**
 * The per-class copy each component declares, keyed by state.
 *
 * Every one of the six states must be present — `ready` included, because the
 * fallback below decides "is this a state I know?" by asking this object, and
 * a missing `ready` would make the ready state fall through to `error`.
 */
export type SurfaceStateCopy = Record<SurfaceState, StateCopy>;

/** Who owns announcements for a composed surface. */
export type LiveRegionMode = 'standalone' | 'delegated';

/**
 * Classes whose copy has already been through the voice rules.
 *
 * Keyed on the constructor, not the instance: the copy is a class-level fact,
 * so a surface rendered a thousand times pays for the check once. A WeakSet
 * so a class that is torn down (a test fixture, a hot reload) is collectable.
 */
const VOICE_CHECKED = new WeakSet<object>();

/** One shared copy of the screen-reader-only style; it ships in every bundle. */
const VISUALLY_HIDDEN_STYLE =
  'position: absolute; inline-size: 1px; block-size: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;';

function announcementText(copy: StateCopy | undefined): string {
  if (copy === undefined) return '';
  let text = copy.title;
  if (copy.detail !== undefined) text += ` ${copy.detail}`;
  if (copy.action !== undefined) text += ` ${copy.action}`;
  return text;
}

/**
 * One template serves BOTH channels — this method rides into every component
 * bundle, and a second near-identical span was measurable against the
 * tightest primitive's byte budget.
 */
function liveChannel(
  channel: 'status' | 'alert',
  copy: StateCopy | undefined,
  kind: SurfaceState | undefined,
): TemplateResult {
  return html`<span
      class="surface-live-region surface-live-${channel}"
      data-kind=${copy === undefined ? nothing : kind}
      role=${channel}
      aria-live=${channel === 'alert' ? 'assertive' : 'polite'}
      aria-atomic="true"
      style=${VISUALLY_HIDDEN_STYLE}
    >${announcementText(copy)}</span>`;
}

/** What `aui-state-action` carries: which state was showing, and its word. */
export type StateActionDetail = {
  readonly state: SurfaceState;
  readonly action: string;
};

/**
 * The one glyph each kind wears: a plus in a ring invites (`empty`), a bang in
 * a triangle warns (`error`), a struck ring says the line is gone (`offline`).
 * All three are drawn in `currentColor` so the kind's tone colours them
 * without a second rule per kind, and `aria-hidden` because the copy beside
 * them already says the same thing in words.
 *
 * `loading` has none: it draws a skeleton silhouette instead (`renderLoading`),
 * and a glyph on top of a placeholder is two marks saying "not yet".
 * `streaming` gets the live indicator rather than a static mark — three dots
 * whose motion IS the message. `ready` never reaches a state block.
 *
 * One `<svg>` with a bound `d`, not three literal templates: the binding is on
 * an ATTRIBUTE, not in child position, so it introduces no comment marker
 * inside the `<svg>` — the parser hazard `renderSurface` documents — and one
 * template is cheaper than three in all eighty component bundles.
 */
const GLYPH_PATHS: Partial<Record<SurfaceState, string>> = {
  empty: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 9v6M9 12h6',
  error: 'M12 4 3.2 20h17.6ZM12 10v4M12 17.2h.01',
  offline: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M6.3 6.3 17.7 17.7',
};

function stateGlyph(kind: SurfaceState): TemplateResult | typeof nothing {
  if (kind === 'streaming') {
    return html`<span class="state-dots"><i></i><i></i><i></i></span>`;
  }
  const path = GLYPH_PATHS[kind];
  if (path === undefined) return nothing;
  return html`<svg
    viewBox="0 0 24 24"
    width="100%"
    height="100%"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    focusable="false"
  ><path d=${path} /></svg>`;
}

/**
 * The default silhouette shown while `loading`: ONE shimmering line.
 *
 * It was three, and three was the wrong default. A silhouette only earns its
 * place if it is the size of the thing it stands in for, and the component
 * that has NOT overridden `renderLoading` is by definition the one nobody has
 * sized -- so the default has to be the smallest honest placeholder, not the
 * largest. Three lines put a ~52px block where the pre-state-language block
 * had a one-line title, and every component that had not written its own
 * silhouette grew by ~40px the moment it started loading. One line is the same
 * mark `stateMark` already uses for the compact notice, which is what makes
 * the two forms of the same state read as the same state.
 *
 * A module constant, not a call: it is the same template for every component
 * that has not overridden `renderLoading`, and Lit compares templates by
 * identity.
 */
const DEFAULT_SILHOUETTE = html`<span class="sk-line"></span>`;

/**
 * Reports that a person pressed a state block's action, from `host`.
 *
 * One event name for all eighty components, because the host handling it is
 * handling "the surface offered a way out and it was taken" — the same
 * decision whatever the surface is. Composed and bubbling so a host listening
 * on an ancestor hears it through the shadow boundary.
 *
 * It reports; it does not act. Nothing here retries, reconnects or clears a
 * filter — the state copy names what the host should do, and the host does it.
 */
export function emitStateAction(host: HTMLElement, state: SurfaceState, action: string): void {
  host.dispatchEvent(
    new CustomEvent<StateActionDetail>('aui-state-action', {
      bubbles: true,
      composed: true,
      detail: { state, action },
    }),
  );
}

/**
 * The two arrival states of a component that KEEPS its ready box.
 *
 * A layout primitive -- Stack, Grid, Container, Box, and the rest -- is
 * exactly as tall as what it arranges. Swapping that for a state block, or
 * stacking a block underneath it, changes the surface's height at the one
 * moment a reader is watching it; measured across the catalog that was a
 * 34-68px jump on every one of them (`geometry-stability.spec.ts`).
 *
 * So both arrival states KEEP the ready layout in flow and lay the state over
 * it. `loading` hides the content's ink but not its box, and fills the
 * reserved space with the silhouette; `streaming` leaves what has already
 * arrived readable and pins the live indicator to the block end. Neither
 * contributes height -- see `.state-keep` in `state-styles.css` -- so the
 * measured box is `ready`'s box exactly.
 *
 * `aria-hidden` and `inert` while `loading`, because the kept content is a
 * spacer at that point: it is invisible, and a reader who could still reach it
 * by tab or by cursor would be reading last render's data as if it were this
 * one's. `streaming` marks nothing: the content there is real and current.
 *
 * `reserved` is the form `SurfaceElement.reservesReadyBox` uses -- the
 * reserved-size contract (`docs/components/states.md`, "Reserved size"). It
 * adds one class, `state-reserved`, whose only effect is the streaming
 * notice: the compact mark alone, the three dots in a chip small enough to
 * sit inside a 16px badge, with the words kept in the DOM for the accessible
 * name but out of sight. The layout primitives pass nothing and keep the
 * worded chip, because a Stack has room for a sentence and a Tag does not.
 *
 * A free function, not a method, for the reason `stateMark` gives: the eight
 * layout primitives call it directly with their own composition, and the base
 * class calls it once for every component that opts into the contract.
 */
export function renderArrivingLayout(
  kind: 'loading' | 'streaming',
  ready: TemplateResult,
  block: TemplateResult,
  reserved = false,
): TemplateResult {
  // Opens with a literal element, and closes with a newline before `</div>`,
  // for the two parser hazards `renderSurface` and `stateBody` record: happy-dom
  // consumes neither a leading nor a trailing lit-html node marker.
  return html`<div
    class=${reserved ? 'state-keep state-reserved' : 'state-keep'}
    data-kind=${kind}
    style="display: contents"
  >
    <div
      class="state-keep-content"
      style="display: contents"
      ?inert=${kind === 'loading'}
      aria-hidden=${kind === 'loading' ? 'true' : nothing}
    >${ready}</div>
    ${block}
  </div>`;
}

const SKELETON_MARK = html`<span class="sk-line"></span>`;

/**
 * The compact mark for a state NOTICE.
 *
 * Ten components show a chip beside content they are KEEPING on screen
 * rather than replacing it with a state block — a transcript that is still
 * arriving, a clipboard whose control is briefly disabled. A 24px glyph and a
 * silhouette column would be wrong there; what the chip needs is the one
 * mark that says which state it is:
 *
 *  - `loading` — a single shimmering line, the smallest honest placeholder;
 *  - `streaming` — the same three dots the block uses, because "still
 *    arriving" is the one thing that must not look finished;
 *  - `offline` — the stale marker alone, the same warning dot;
 *  - everything else — the kind's glyph.
 *
 * A free function and NOT a method on `SurfaceElement`, deliberately: a method
 * is reachable from every subclass, so every one of the eighty-one component
 * bundles would carry this and its skeleton mark. As a function it is
 * tree-shaken out of the seventy-one components that show no notice, which is
 * the difference between `list-row` fitting the 12 KB budget and not.
 */
export function stateMark(kind: SurfaceState): TemplateResult {
  return kind === 'offline'
    ? html`<span class="state-stale" aria-hidden="true"></span>`
    : html`<span class="state-glyph" part="state-glyph" aria-hidden="true"
        >${kind === 'loading' ? SKELETON_MARK : stateGlyph(kind)}</span
      >`;
}

/** The shared inside of a state block. Both entry points below feed this. */
function stateBody(
  kind: SurfaceState,
  title: string,
  detail: string | undefined,
  action: string | undefined,
  silhouette: TemplateResult,
  onAction: (action: string) => void,
): TemplateResult {
  // Opens with a LITERAL element, never a binding, for the reason
  // `renderSurface` records: happy-dom's parser cannot consume Lit's leading
  // node marker, and a body that began with `${glyph}` rendered empty under
  // it. The lead slot is therefore always emitted; only its class and its
  // content change with the kind.
  return html`<span
      class=${kind === 'loading' ? 'state-skeleton' : 'state-glyph'}
      part="state-glyph"
      aria-hidden="true"
      >${kind === 'loading' ? silhouette : stateGlyph(kind)}</span
    >
    <span class="state-text">
      <span class="state-title">${title}</span>
      ${detail !== undefined ? html`<span class="state-detail">${detail}</span>` : nothing}
      ${action !== undefined
        ? // No whitespace between the tag and the label: `.state-action`'s
          // textContent is the assertion half a dozen component suites make
          // about their own copy, and an indented label is not the copy.
          html`<button
            class="state-action"
            part="state-action"
            type="button"
            @click=${() => onAction(action)}
          >${action}</button>`
        : nothing}
    </span>
    <span class="state-stale" ?hidden=${kind !== 'offline'} aria-hidden="true"></span>`;
}

/**
 * The state block's inside, for a component that is NOT a `SurfaceElement`.
 *
 * Ten catalog entries extend `LitElement` directly — they own their whole
 * render and never wanted the base class — but their state block is the same
 * state block, and a shared design language that skipped ten components would
 * not be shared.
 *
 * `silhouette` is the one thing `SurfaceElement`'s `renderLoading()` override
 * gives a subclass, offered here as a parameter so an entry outside the base
 * class is not forced into the generic single bar either: `chart` draws a
 * block, `data-grid` draws rows, `stat-tile` draws a label and a figure. Omit
 * it and the default one line is used.
 *
 * `SurfaceElement` subclasses call the protected method of the same name
 * instead; it is the same body with their `renderLoading()` in it.
 */
export function renderStateBody(
  host: HTMLElement,
  kind: SurfaceState,
  title: string,
  detail?: string,
  action?: string,
  silhouette: TemplateResult = DEFAULT_SILHOUETTE,
): TemplateResult {
  return stateBody(kind, title, detail, action, silhouette, (label) =>
    emitStateAction(host, kind, label),
  );
}

function assertOwnStateCopy(ctor: typeof SurfaceElement): void {
  if (VOICE_CHECKED.has(ctor)) return;

  // `Object.hasOwn`, not a truthiness test on the inherited value. A subclass
  // that forgets its copy would otherwise silently inherit whatever its parent
  // declared and ship another component's words — a component's voice is its
  // own, and borrowing it is a defect that renders perfectly.
  if (!Object.hasOwn(ctor, 'stateCopy') || ctor.stateCopy === undefined) {
    throw new Error(
      `${ctor.name} extends SurfaceElement without declaring its own ` +
        `static stateCopy. The five designed states are not optional.`,
    );
  }

  assertStateCopy(ctor.stateCopy);
  VOICE_CHECKED.add(ctor);
}

/**
 * The base every surface component extends: it owns the five designed states
 * so a component only has to know how to draw itself when it has something to
 * draw.
 *
 * The interval between asking and answering is most of an agent interaction,
 * and it is where agent UIs are consistently worst (`states.ts`). Ten
 * components had each hand-rolled the same `STATE_COPY` constant and the same
 * `<div class="state">` branch; at ~55 components that is fifty-five chances to
 * get the fallback, the ARIA role, or the part name subtly wrong. Here it is
 * one implementation with one set of tests.
 *
 * ### Where the copy lives, and why it is a static field
 *
 * `stateCopy` is a **static field on the subclass**, not a constructor
 * argument and not an abstract getter:
 *
 *  - A **constructor argument** is unavailable. Custom element constructors are
 *    invoked by the browser with no arguments (`document.createElement`, and
 *    parsing markup), so nothing could pass it. A subclass calling
 *    `super(COPY)` would work, but it makes the copy an instance fact — one
 *    reference per element on screen, and unreadable without an instance.
 *  - An **abstract getter** would be enforced by the compiler, which is a real
 *    advantage, but it costs every subclass a getter that returns a module
 *    constant, and it is still only readable from an instance.
 *  - A **static field** is the shape the copy already has everywhere else: the
 *    catalog entry passes the same object as `states:` to `defineComponent`,
 *    and the guards read it from the entry with no element mounted. One
 *    object, reachable from the class and from the manifest, is the whole
 *    argument. TypeScript has no `abstract static`, so the requirement is
 *    enforced at construction instead — see `assertOwnStateCopy`, which fails
 *    loudly rather than rendering someone else's words.
 *
 * ### The CSS
 *
 * This class emits the class names every component's own stylesheet already
 * targets (`.state`, `.state-title`, `.state-detail`, `.state-action`) plus
 * the shared shape (`.state-glyph`, `.state-text`, `.state-stale`,
 * `.state-skeleton`, `.sk-*`). It still declares no `styles` of its own —
 * Lit's `static styles` is per-CLASS, and a base-class value would be
 * overwritten by every subclass's own declaration. The stylesheet is exported
 * separately as `stateStyles` from `./state-styles.js`, and a component
 * adopts it by putting it FIRST in its own list:
 *
 * ```ts
 * static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
 * ```
 *
 * First, not last, so anything the component writes about its own state block
 * still wins.
 */
export abstract class SurfaceElement extends LitElement {
  /** Marker used by generated catalogs to publish inherited surface contracts. */
  static readonly ownsSurfaceLiveRegions = true;

  /**
   * This component's words for each state. Every subclass MUST declare its own.
   *
   * Declared here only so the type is stated once; the value is always the
   * subclass's. `undefined` on this class is what makes a subclass that forgot
   * detectable at construction.
   */
  static stateCopy: SurfaceStateCopy | undefined;

  /**
   * Which of the designed states to show. `ready` renders the component.
   *
   * Reflected, so `:host([state='loading'])` matches in the component's own
   * stylesheet — the idiom this library's CSS already uses to style a surface
   * by its state without the element having to thread a class through render.
   */
  @property({ type: String, reflect: true }) accessor state: SurfaceState = 'ready';

  /**
   * Who announces this surface's state changes.
   *
   * Keep `standalone` when the component is responsible for its own polite and
   * assertive channels. Set `delegated` only when a composing host owns an
   * equivalent conditional announcement. The attribute reflects so one
   * delegated parent also quiets SurfaceElement children projected beneath it.
   */
  @property({ type: String, attribute: 'live-region-mode', reflect: true })
  accessor liveRegionMode: LiveRegionMode = 'standalone';

  /** Structural surfaces can explicitly opt out of announcing state changes. */
  protected get announcesStateTransitions(): boolean {
    if (this.liveRegionMode === 'delegated') return false;
    const parent = this.parentElement;
    return parent === null || parent.closest(
      '[live-region-mode="delegated"], [data-aui-live-region-owner="host"]',
    ) === null;
  }

  private liveRegionMounted = false;
  private lastRenderedState: SurfaceState = 'ready';
  private announcedState: SurfaceState | undefined;

  private surfaceLocaleSubscription: (() => void) | undefined;

  constructor() {
    super();
    // At construction, not at first render: bad copy is an authoring defect,
    // and the earliest possible failure is the one a developer can act on.
    assertOwnStateCopy(this.constructor as typeof SurfaceElement);

    // A controller cannot be bypassed by a subclass lifecycle override that
    // forgets to call `super.updated()`. Sixteen catalog surfaces override
    // render(), and several other surfaces own an updated() hook, so the live
    // region contract has to sit below both extension points.
    this.addController({
      hostUpdate: () => {
        const kind = this.stateKind;
        if (!this.announcesStateTransitions) {
          // Delegation is an ownership boundary, not merely hidden markup.
          // Clear the queued copy and make a later return to standalone mount
          // empty, so an old transition is never replayed on reactivation.
          this.liveRegionMounted = false;
          this.lastRenderedState = kind;
          this.announcedState = undefined;
          return;
        }
        if (!this.liveRegionMounted) {
          // The first browser render must expose an EMPTY live region. Initial
          // content is ordinary page content, not a change to announce.
          this.liveRegionMounted = true;
          this.lastRenderedState = kind;
          return;
        }
        if (kind === this.lastRenderedState) return;

        this.lastRenderedState = kind;
        this.announcedState = kind;
      },
      // Same reason the transition bookkeeping above is a controller: sixteen
      // surfaces override `updated()` and several of them do not call
      // `super.updated()`, so a base-class `updated()` would be silently
      // skipped on exactly the components with the most composition to get
      // wrong. A controller cannot be overridden away.
      hostUpdated: () => {
        if (!devWarningsEnabled()) return;
        // A microtask past the update, not inline: the common imperative
        // sequence is `append(el)` — which triggers the first update — and
        // THEN `el.append(child)`, both in one task. Reading projected light
        // DOM inline would report a slot that is filled a line later.
        queueMicrotask(() => this.reportDevWarnings());
      },
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.surfaceLocaleSubscription?.();
    this.surfaceLocaleSubscription = subscribeLocaleContext(this, () => this.requestUpdate());
  }

  override disconnectedCallback(): void {
    this.surfaceLocaleSubscription?.();
    this.surfaceLocaleSubscription = undefined;
    super.disconnectedCallback();
  }

  /**
   * The state actually rendered, after the unknown-state fallback.
   *
   * Model-generated props: an unrecognised state becomes `error` rather than
   * an unlabelled blank frame. This is the single most important line in the
   * class — a surface driven by a model will eventually be handed `"Loading"`,
   * `"pending"`, or nothing at all, and the honest answer to "I do not know
   * what this state is" is an error a person can read, never an empty box.
   */
  protected get stateKind(): SurfaceState {
    const copy = (this.constructor as typeof SurfaceElement).stateCopy!;
    return Object.hasOwn(copy, this.state) ? this.state : 'error';
  }

  /**
   * Downgrades a claimed-`ready` state to `error` when `value` is blank.
   *
   * `aui-eyebrow`, `aui-list-row`, and `aui-record-header` each
   * independently wrote this exact ternary for their own single required
   * "name" field — a row/label/header claiming ready with nothing in it is
   * as dishonest as an unlabelled blank frame, the same reasoning
   * `stateKind`'s own doc above states for the whole state system, just
   * applied to one field. Call it from a subclass's `stateKind` override:
   * `return this.requireNonBlank(super.stateKind, this.title);`.
   */
  protected requireNonBlank(kind: SurfaceState, value: string): SurfaceState {
    return kind === 'ready' && value.trim() === '' ? 'error' : kind;
  }

  /**
   * Development-only checks for a composition that renders but is wrong.
   *
   * Overridden by the components that have one. It is called only while
   * `enableDevWarnings()` is in effect, only on an element still in the
   * document, and only when the host ASKED for `ready` — the state the host
   * set, not `stateKind`, because the whole value of the warning is explaining
   * a component that quietly downgraded itself to `error` or `empty`. Fire-once
   * is `warnDev`'s job, so a check states its condition plainly and does no
   * bookkeeping of its own.
   */
  protected reportCompositionDefects(): void {}

  /**
   * The base check every surface gets, plus a call into the subclass hook.
   *
   * `stateKind` already turns an unrecognised state into a readable `error`
   * for the person looking at the screen. Nothing tells the developer that
   * `state="Loading"` was a typo rather than a deliberate failure, which is
   * the one thing they could act on.
   */
  private reportDevWarnings(): void {
    if (!this.isConnected) return;
    const copy = (this.constructor as typeof SurfaceElement).stateCopy!;
    if (!Object.hasOwn(copy, this.state)) {
      warnDev(
        this,
        'unknown-state',
        `state="${String(this.state)}" is not one of the designed states, so the ` +
          `error state is rendered instead.`,
      );
      return;
    }
    if (this.state === 'ready') this.reportCompositionDefects();
  }

  /**
   * The visible state block: the shared `part="state"` every component exposes
   * while a designed non-ready state is visible. It carries NO ARIA role.
   *
   * Announcements belong to the persistent channels in `renderSurface()`
   * below, and to them alone (#96). A role here would make every transition
   * arrive twice — once from the channel, once from this block entering the
   * tree with the same words — which is what a screen-reader user actually
   * heard before U-018. Inserting a populated live region is not a reliable
   * notification anyway, so the block that duplicates it is the one that goes.
   *
   * `protected`, not private, because a few components legitimately show their
   * body *and* a state block at once — StatTile keeps the last known figure
   * under `offline`, since a stale number with a clear warning beats an empty
   * tile that reads as zero. That case now has a hook of its own
   * (`keepsContentWhenOffline`); this stays protected for the rest, which
   * compose the block into a layout of their own.
   */
  protected renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const { title, detail, action } = this.stateCopyFor(kind);
    // The `!== undefined` tests below are exactly the `'detail' in copy` checks
    // every component hand-rolls today: `exactOptionalPropertyTypes` forbids an
    // explicit `detail: undefined`, so a key that is present always has a value.
    //
    // `data-kind` stays: it is how a stylesheet and a test tell the states
    // apart. Urgency is expressed by WHICH channel speaks — assertive for
    // `error`, polite for everything else — not by a role on this block.
    return html`
      <div class="state" part="state" data-kind=${kind}>
        ${this.renderStateBody(kind, title, detail, action)}
      </div>
    `;
  }

  /**
   * The prefix of this element's state message keys (`<prefix>.state.<kind>.title`
   * and so on). The registered tag by default: it is the component's stable
   * public identity, where a constructor name is not (bundlers shorten those).
   * A component whose translations were published under another namespace
   * overrides this instead of re-implementing `renderStateBlock`.
   */
  protected get stateMessageKey(): string {
    return this.localName;
  }

  /**
   * This element's copy for `kind`, resolved through the locale context under
   * `stateMessageKey`. The one place the three message keys are spelled, so a
   * component that composes the state block into a layout of its own gets the
   * same localized words the shared block shows.
   */
  protected stateCopyFor(kind: SurfaceState): {
    readonly title: string;
    readonly detail: string | undefined;
    readonly action: string | undefined;
  } {
    const copy = (this.constructor as typeof SurfaceElement).stateCopy![kind];
    const localeContext = getLocaleContext(this);
    const messageKey = `${this.stateMessageKey}.state.${kind}`;
    return {
      title: formatMessage(localeContext, `${messageKey}.title`, copy.title),
      detail:
        copy.detail === undefined
          ? undefined
          : formatMessage(localeContext, `${messageKey}.detail`, copy.detail),
      action:
        copy.action === undefined
          ? undefined
          : formatMessage(localeContext, `${messageKey}.action`, copy.action),
    };
  }

  /**
   * The INSIDE of a state block: glyph (or skeleton), copy, action.
   *
   * Split out from `renderStateBlock` because twenty-seven components already
   * owned the `<div class="state">` wrapper for their own reasons — a block
   * composed beside a body and toggled with `?hidden`, a host-supplied empty
   * note, a component-local `formatMessage` key. Those keep their wrapper and
   * call this, so the shared shape reaches every component without any of them
   * having to give up the composition it needed the override for.
   *
   * `detail`/`action` are already-localized strings, not the raw copy: a
   * caller that resolved them through its own message keys must not have them
   * resolved a second time here.
   */
  protected renderStateBody(
    kind: SurfaceState,
    title: string,
    detail?: string,
    action?: string,
  ): TemplateResult {
    return stateBody(kind, title, detail, action, this.renderLoading(), (label) =>
      this.emitStateAction(kind, label),
    );
  }

  /**
   * The silhouette shown while `loading`. Override it with the shape of THIS
   * component's ready layout — a placeholder only earns its place if it is the
   * size of the thing it stands in for, and a generic bar that
   * the real content then displaces is a layout jump with extra steps.
   *
   * Return the primitives ONLY — the `.state-skeleton` wrapper and its
   * `aria-hidden` are supplied around whatever this returns, so an override
   * never has to remember them. Build it out of the shared primitives so the
   * shimmer, the reduced-motion fallback and the forced-colours fallback come
   * with it: `.sk-line`, `.sk-block`, `.sk-circle`, and `.sk-row` to lay a
   * group out horizontally.
   *
   * ```ts
   * protected override renderLoading(): TemplateResult {
   *   return html`<span class="sk-row"><span class="sk-circle"></span
   *     ><span class="sk-line"></span></span>`;
   * }
   * ```
   */
  protected renderLoading(): TemplateResult {
    return DEFAULT_SILHOUETTE;
  }

  /**
   * What is drawn while `streaming`. The notice alone by default; a component
   * that already has partial content overrides this to keep it on screen with
   * the live indicator beneath — that is what `streaming` means, and hiding
   * what already arrived is the one thing it must not do:
   *
   * ```ts
   * protected override renderStreaming(): TemplateResult {
   *   return html`<div class="root">
   *     ${this.renderReady()}${this.renderStateBlock('streaming')}
   *   </div>`;
   * }
   * ```
   *
   * Open the template with a real element, never with `${…}` — see
   * `renderOffline` for why.
   */
  protected renderStreaming(): TemplateResult {
    if (this.reservesReadyBox) return this.renderReservedBox('streaming');
    return this.renderStateBlock('streaming');
  }

  /**
   * Whether the two arrival states occupy the box the ready render occupies.
   *
   * The reserved-size contract (`docs/components/states.md`, "Reserved
   * size"). `false` by default: a component nobody has sized shows the
   * one-line silhouette in a state block of its own, which is the smallest
   * honest placeholder but not the size of what is coming. Return `true` and
   * `loading` and `streaming` both render `renderReady()` in flow underneath
   * the state -- the silhouette over it, hidden and inert; the live indicator
   * beside it, readable -- so the measured box is `ready`'s box by
   * construction, on every font rasterizer, with no size to declare
   * (`renderArrivingLayout`).
   *
   * What opting in asks of a component, and why it is not the default:
   * `renderReady()` is then called BEFORE its data has arrived, so it must
   * render an honest empty shape from blank props rather than throw; and a
   * control it draws stays in the tree while streaming, where it must refuse a
   * press -- `aui-button` reports `aria-busy` and drops the activation,
   * `aui-toggle` disables its switch. `offline` is unaffected; that is
   * `keepsContentWhenOffline`'s question.
   */
  protected get reservesReadyBox(): boolean {
    return false;
  }

  /** The reserved-size form of an arrival state. See `reservesReadyBox`. */
  private renderReservedBox(kind: 'loading' | 'streaming'): TemplateResult {
    return renderArrivingLayout(kind, this.renderReady(), this.renderStateBlock(kind), true);
  }

  /**
   * Whether the body stays on screen under `offline`.
   *
   * `false` by default: a component with nothing stale to show has nothing to
   * keep. Set it `true` when the last content received is still worth reading
   * — a stale figure with a clear warning beats an empty tile that reads as
   * zero — and `renderOffline` then draws the body followed by the marked
   * state block.
   */
  protected get keepsContentWhenOffline(): boolean {
    return false;
  }

  /** What is drawn while `offline`. See `keepsContentWhenOffline`. */
  protected renderOffline(): TemplateResult {
    if (!this.keepsContentWhenOffline) return this.renderStateBlock('offline');
    // `display: contents` rather than a bare `${…}${…}` template, for the
    // reason `renderSurface` records: a template that OPENS with a binding
    // starts its markup with lit-html's `<?>` node marker, which happy-dom
    // escapes into text instead of parsing as a comment. The wrapper is
    // invisible to layout, so the body and the block lay out as siblings.
    return html`<div class="surface-offline-root" style="display: contents">
      ${this.renderReady()}${this.renderStateBlock('offline')}
    </div>`;
  }

  /**
   * Reports that a person pressed a state block's action — see the free
   * `emitStateAction` for the event's shape and its reporting-not-acting rule.
   *
   * Overridable: a component with its OWN action event overrides this and
   * dispatches both, so an existing listener keeps working.
   */
  protected emitStateAction(state: SurfaceState, action: string): void {
    emitStateAction(this, state, action);
  }

  /**
   * What this component draws when it has something to draw.
   *
   * The only method a subclass has to write. It is never called for a
   * non-ready state, so it may assume its data is present -- unless the
   * subclass returns `true` from `reservesReadyBox`, in which case it is also
   * the spacer under `loading` and `streaming` and must render from blank
   * props without throwing.
   */
  protected abstract renderReady(): TemplateResult;

  /**
   * Wraps a subclass-owned render result in persistent polite and assertive
   * channels. Both mount empty; only the channel matching a later non-ready
   * transition is populated, and `ready` clears both. A component overriding
   * render() must call this exactly once.
   *
   * These two channels are the ONLY place a state transition is announced.
   * Nothing else a surface draws for the same state — the visible block, a
   * transient notice beside the body — may carry `role="status"` or
   * `role="alert"`, or the transition is heard twice
   * (`tools/guards/announcements.test.ts`).
   */
  protected renderSurface(content: TemplateResult): TemplateResult {
    const kind = this.announcedState;
    const copy = kind === undefined || kind === 'ready'
      ? undefined
      : (this.constructor as typeof SurfaceElement).stateCopy![kind];
    const politeCopy = kind !== 'error' ? copy : undefined;
    const assertiveCopy = kind === 'error' ? copy : undefined;

    if (!this.announcesStateTransitions) {
      return html`<div class="surface-render-root" style="display: contents">${content}</div>`;
    }

    // Open with a literal element rather than a template binding. happy-dom's
    // parser cannot consume Lit's leading node marker, and this shared method
    // is also the DOM-level contract every render override exercises.
    return html`<div class="surface-render-root" style="display: contents">
      ${liveChannel('status', politeCopy, kind)}
      ${liveChannel('alert', assertiveCopy, kind)}
      ${content}
    </div>`;
  }

  override render(): TemplateResult {
    return this.renderSurface(this.renderStateView(this.stateKind));
  }

  /**
   * Routes one state to the hook that owns it. `streaming` and `offline` are
   * the two states that may legitimately keep content on screen, so each has
   * its own overridable hook; the rest are the state block alone.
   */
  protected renderStateView(kind: SurfaceState): TemplateResult {
    if (kind === 'ready') return this.renderReady();
    if (kind === 'streaming') return this.renderStreaming();
    if (kind === 'offline') return this.renderOffline();
    if (kind === 'loading' && this.reservesReadyBox) return this.renderReservedBox('loading');
    return this.renderStateBlock(kind);
  }
}
