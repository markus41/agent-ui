import type { ReactiveController, ReactiveControllerHost } from 'lit';

export type OverlayHost = ReactiveControllerHost & Element;

/** Which edge, if any, this update cycle crossed. */
export type OverlayEdge = 'opening' | 'closing' | null;

/** How an overlay finds the element that held focus before it opened. */
export type FocusProbe = (host: Element) => HTMLElement | null;

/**
 * Duck-typed rather than `instanceof HTMLElement`: a test environment or a
 * second window realm has its own `HTMLElement`, and an `instanceof` check
 * across realms is false for an element that focuses perfectly well.
 */
function asFocusable(node: unknown): HTMLElement | null {
  return node !== null &&
    node !== undefined &&
    typeof (node as HTMLElement).focus === 'function'
    ? (node as HTMLElement)
    : null;
}

/**
 * The focused element as the host's own root sees it. The default probe.
 *
 * `document.activeElement` is the wrong question inside a shadow root: it
 * resolves to the shadow HOST, so a restore built on it hands focus to the
 * wrong element — and nothing throws, focus simply lands somewhere a person
 * did not ask for. Asking `getRootNode()` is the same question asked of the
 * root that actually holds the focus.
 */
export const activeElementInRoot: FocusProbe = (host) => {
  const root = host.getRootNode() as Document | ShadowRoot;
  return asFocusable(root.activeElement);
};

/**
 * The deepest focused element, walking every open shadow root.
 *
 * `document.activeElement` stops at a shadow host, so a control nested inside
 * another component's shadow root is invisible to it. An overlay that must
 * restore focus to the actual invoking control — rather than to whichever
 * component happened to contain it — needs this walk.
 */
export const deepActiveElement: FocusProbe = (host) => {
  let active: Element | null = host.ownerDocument.activeElement;
  while (active != null && active.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return asFocusable(active);
};

export interface OverlayControllerOptions {
  /** Reads the host's controlled `open` prop. Never written here. */
  readonly isOpen: () => boolean;
  /** How to find what held focus. Defaults to {@link activeElementInRoot}. */
  readonly probe?: FocusProbe;
}

/**
 * The open/closed edge of a controlled overlay, and the focus it owes back.
 *
 * ### The two things every overlay in this library got wrong separately
 *
 * **Treating the first render as an opening.** An overlay that is already
 * `open` when it mounts did not just open — nothing a person did put it there
 * — and taking focus at page load is the one thing an overlay must never do.
 * The fix is to seed the bookkeeping in `firstUpdated`, which runs before
 * `updated` in the same cycle, so the first cycle reports no edge at all.
 *
 * **Losing the element focus is owed back to.** Closing has to hand focus to
 * whatever opened the overlay, which means capturing it at the opening edge
 * and holding it across an arbitrary number of renders.
 *
 * ### What stays with the consumer, and why
 *
 * No focus TRAP. That is not an omission: `aui-dialog` gets its trap from
 * the native `<dialog>` top layer and a hand-rolled one beside it is exactly
 * the defect that file exists to avoid, while `aui-menu` is non-modal and
 * deliberately has none — Tab leaves it and asks the host to close. A trap in
 * here would be wrong for both consumers.
 *
 * No dismissal event, no outside-press catcher, and no `showModal()`. Those
 * are the halves that genuinely differ: a menu renders its own full-viewport
 * catcher one rung down the shared z ladder, while a dialog is put into the
 * browser's top layer imperatively and gets inertness for free.
 *
 * `open` is always the host's prop and this controller never writes it. A
 * controlled overlay that closed itself is one that can disagree with the
 * host's own state, or discard a person's work without the host hearing.
 */
export class OverlayController implements ReactiveController {
  private lastOpen = false;

  private returnTo: HTMLElement | null = null;

  private readonly probe: FocusProbe;

  constructor(
    private readonly host: OverlayHost,
    private readonly options: OverlayControllerOptions,
  ) {
    this.probe = options.probe ?? activeElementInRoot;
    host.addController(this);
  }

  /**
   * Whether this cycle is the one that opens the overlay, readable BEFORE the
   * edge is advanced.
   *
   * `willUpdate` needs the question answered without consuming the answer —
   * `aui-menu` puts its tab stop back on the first action here — and only
   * {@link settle} advances the bookkeeping.
   */
  get isOpening(): boolean {
    return this.options.isOpen() && !this.lastOpen;
  }

  /** What focus is owed back to, if anything has been captured. */
  get returnTarget(): HTMLElement | null {
    return this.returnTo;
  }

  /**
   * Seeds the bookkeeping from `firstUpdated` so a mounted-open overlay is
   * never mistaken for one that just opened.
   */
  seed(): void {
    this.lastOpen = this.options.isOpen();
  }

  /**
   * Reports which edge this cycle crossed and advances the bookkeeping. Call
   * once per `updated`.
   */
  settle(): OverlayEdge {
    const open = this.options.isOpen();
    const edge: OverlayEdge = open && !this.lastOpen
      ? 'opening'
      : !open && this.lastOpen
        ? 'closing'
        : null;
    this.lastOpen = open;
    return edge;
  }

  /** Remembers what holds focus now, so closing can hand it back. */
  capture(): void {
    this.returnTo = this.probe(this.host);
  }

  /**
   * Forgets what focus was owed to, without moving it.
   *
   * The case this exists for: Tab out of a non-modal overlay. The browser owns
   * that focus move, and restoring the opener over the browser's new target
   * would yank a person back to where they just left.
   */
  release(): void {
    this.returnTo = null;
  }

  /** Hands focus back to whatever was captured, then forgets it. */
  restore(options?: FocusOptions): void {
    const target = this.returnTo;
    this.returnTo = null;
    target?.focus(options);
  }

  /**
   * Drops the captured element when the host leaves the document.
   *
   * An overlay removed while open would otherwise hold a reference to a
   * control that may itself have been torn down, and hand focus to it on some
   * later close. A consumer that still needs the target during its own
   * teardown reads {@link returnTarget} BEFORE calling
   * `super.disconnectedCallback()`, which is what runs this hook.
   */
  hostDisconnected(): void {
    this.returnTo = null;
  }
}
