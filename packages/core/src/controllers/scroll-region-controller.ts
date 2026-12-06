import { css, html, render, type ReactiveController, type ReactiveControllerHost } from 'lit';
import { formatMessage, getLocaleContext } from '../localization.js';

const focusTargets = 'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable="true"]';

type ScrollHost = ReactiveControllerHost & HTMLElement & { renderRoot: ParentNode };

export const scrollRegionStyles = css`
  .scroll-hint {
    display: none;
    align-items: center;
    gap: var(--aui-space-1, 4px);
    margin: 0;
    padding: var(--aui-space-1, 4px) var(--aui-space-2, 8px);
    color: var(--aui-text, #f7f9fc);
    font-size: var(--aui-fs-caption, 14px);
  }

  .scroll-hint:has(+ [data-inline-overflow]) {
    display: flex;
  }

  [data-keyboard-scroll]:focus-visible {
    outline: var(--aui-focus-width, 2px) solid var(--aui-focus-ring, light-dark(#0d6f6a, #3dd6d0));
    outline-offset: calc(-1 * var(--aui-focus-width, 2px));
  }
`;

function hasFocusTarget(region: HTMLElement): boolean {
  return Array.from(region.querySelectorAll<HTMLElement>(focusTargets)).some((element) =>
    element.tabIndex >= 0 && !element.matches(':disabled') &&
    !element.closest('[hidden],[inert],[aria-hidden="true"]') && element.getClientRects().length > 0,
  );
}

/** Show a sideways-scroll cue only while the region actually overflows. */
export class ScrollRegionController implements ReactiveController {
  protected region: HTMLElement | null = null;
  private hint: HTMLParagraphElement | null = null;
  private observer: ResizeObserver | undefined;

  constructor(
    private readonly host: ScrollHost,
    private readonly selector: string,
  ) {
    host.addController(this);
  }

  hostUpdated(): void {
    if (!this.host.isConnected) return;
    const region = this.host.renderRoot.querySelector<HTMLElement>(this.selector);
    if (region !== this.region) this.observe(region);
    this.renderHint();
    this.measure();
  }

  hostDisconnected(): void {
    this.observe(null);
  }

  private observe(region: HTMLElement | null): void {
    this.hint?.remove();
    this.hint = null;
    this.observer?.disconnect();
    this.observer = undefined;
    this.region = region;
    if (!region) return;
    this.hint = this.host.ownerDocument.createElement('p');
    this.hint.className = 'scroll-hint';
    this.hint.id = 'scroll-hint';
    region.before(this.hint);
    if (typeof ResizeObserver === 'undefined') return;
    this.observer = new ResizeObserver(this.measure);
    this.observer.observe(region);
    for (const child of region.children) this.observer.observe(child);
  }

  private renderHint(): void {
    if (!this.hint) return;
    const copy = formatMessage(getLocaleContext(this.host), 'common.scrollInline', 'Scroll sideways to see more');
    render(html`<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8h12M5 5 2 8l3 3m6-6 3 3-3 3"/></svg>${copy}`, this.hint);
  }

  private readonly measure = (): void => {
    const region = this.region;
    if (!region) return;
    const visible = region.clientWidth > 0 && !region.closest('[inert],[aria-hidden="true"]');
    const inline = visible && region.scrollWidth > region.clientWidth + 1;
    region.toggleAttribute('data-inline-overflow', inline);
    this.measured(region, inline, visible && region.scrollHeight > region.clientHeight + 1);
  };

  /** Extension point called after each overflow measurement. */
  protected measured(_region: HTMLElement, _inline: boolean, _block: boolean): void {}
}

/** Adds a named keyboard scroll stop when read-only content overflows without a reachable control. */
export class KeyboardScrollRegionController extends ScrollRegionController {
  constructor(host: ScrollHost, selector: string, private readonly label: () => string) {
    super(host, selector);
  }

  protected override measured(region: HTMLElement, inline: boolean, block: boolean): void {
    this.updateKeyboardAccess(region, inline, (inline || block) && !hasFocusTarget(region));
  }

  private updateKeyboardAccess(region: HTMLElement, inline: boolean, needsStop: boolean): void {
    if (needsStop) {
      region.setAttribute('data-keyboard-scroll', '');
      region.setAttribute('role', 'region');
      region.setAttribute('aria-label', this.label());
      region.tabIndex = 0;
      if (inline) region.setAttribute('aria-describedby', 'scroll-hint');
      else region.removeAttribute('aria-describedby');
      return;
    }
    if (!region.hasAttribute('data-keyboard-scroll')) return;
    for (const name of ['data-keyboard-scroll', 'role', 'aria-label', 'aria-describedby', 'tabindex']) {
      region.removeAttribute(name);
    }
  }
}
