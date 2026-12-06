import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { TooltipPlacement } from './tooltip.js';

type Side = 'top' | 'bottom' | 'left' | 'right';
type Bounds = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
type TooltipHost = ReactiveControllerHost & HTMLElement & { renderRoot: ParentNode };

const opposite: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const sides: readonly Side[] = ['top', 'bottom', 'left', 'right'];

function preferredSide(placement: TooltipPlacement, rtl: boolean): Side {
  if (placement === 'start') return rtl ? 'right' : 'left';
  if (placement === 'end') return rtl ? 'left' : 'right';
  return placement;
}

function viewportBounds(view: Window, gap: number): Bounds {
  const viewport = view.visualViewport;
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  return {
    left: left + gap,
    top: top + gap,
    right: left + (viewport?.width ?? view.document.documentElement.clientWidth) - gap,
    bottom: top + (viewport?.height ?? view.document.documentElement.clientHeight) - gap,
  };
}

function bubblePosition(
  anchor: DOMRect, bubble: DOMRect, bounds: Bounds, preferred: Side, gap: number, rtl: boolean,
) {
  const available: Record<Side, number> = {
    top: anchor.top - bounds.top,
    bottom: bounds.bottom - anchor.bottom,
    left: anchor.left - bounds.left,
    right: bounds.right - anchor.right,
  };
  const needed = { top: bubble.height, bottom: bubble.height, left: bubble.width, right: bubble.width };
  const side = [preferred, opposite[preferred], ...sides].find(candidate => available[candidate] >= needed[candidate] + gap)
    ?? sides.reduce((roomiest, candidate) => available[candidate] > available[roomiest] ? candidate : roomiest, preferred);
  const alignment = rtl ? anchor.right - bubble.width : anchor.left;
  const left = { left: anchor.left - bubble.width - gap, right: anchor.right + gap, top: alignment, bottom: alignment };
  const center = anchor.top + (anchor.height - bubble.height) / 2;
  const top = { left: center, right: center, top: anchor.top - bubble.height - gap, bottom: anchor.bottom + gap };
  return {
    left: Math.max(bounds.left, Math.min(left[side], bounds.right - bubble.width)),
    top: Math.max(bounds.top, Math.min(top[side], bounds.bottom - bubble.height)),
  };
}

type Anchor = {
  root: HTMLElement;
  bubble: HTMLElement;
  view: Window;
  scrollRoot: Node;
  floating: boolean;
};

/** Keep an open tooltip on screen without moving its trigger or focus. */
export class TooltipPosition implements ReactiveController {
  private anchor: Anchor | undefined;
  private observer: ResizeObserver | undefined;
  private frame = 0;

  constructor(private readonly host: TooltipHost, private readonly placement: () => TooltipPlacement) {
    host.addController(this);
  }

  open(): void {
    if (this.anchor) return;
    const root = this.host.renderRoot.querySelector<HTMLElement>('.root');
    const bubble = this.host.renderRoot.querySelector<HTMLElement>('.bubble');
    const view = this.host.ownerDocument.defaultView;
    if (!root || !bubble || !view) return;
    const floating = typeof bubble.showPopover === 'function';
    if (floating) {
      bubble.setAttribute('popover', 'manual');
      bubble.setAttribute('data-floating', '');
      bubble.showPopover();
    }
    const scrollRoot = this.host.getRootNode();
    this.anchor = { root, bubble, view, scrollRoot, floating };
    view.addEventListener('resize', this.schedule);
    view.visualViewport?.addEventListener('resize', this.schedule);
    view.visualViewport?.addEventListener('scroll', this.schedule);
    this.host.ownerDocument.addEventListener('scroll', this.schedule, true);
    scrollRoot.addEventListener('scroll', this.schedule, true);
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.schedule);
      this.observer.observe(root);
      this.observer.observe(bubble);
    }
    this.position();
  }

  close(): void {
    if (!this.anchor) return;
    const { bubble, view, scrollRoot, floating } = this.anchor;
    this.anchor = undefined;
    view.cancelAnimationFrame(this.frame);
    this.frame = 0;
    view.removeEventListener('resize', this.schedule);
    view.visualViewport?.removeEventListener('resize', this.schedule);
    view.visualViewport?.removeEventListener('scroll', this.schedule);
    this.host.ownerDocument.removeEventListener('scroll', this.schedule, true);
    scrollRoot.removeEventListener('scroll', this.schedule, true);
    this.observer?.disconnect();
    this.observer = undefined;
    if (floating) bubble.hidePopover();
    for (const name of ['popover', 'data-floating', 'data-positioned']) bubble.removeAttribute(name);
    for (const name of ['left', 'top', 'max-inline-size']) bubble.style.removeProperty(name);
  }

  hostUpdated(): void { this.schedule(); }

  hostDisconnected(): void { this.close(); }

  private readonly schedule = (): void => {
    if (!this.anchor || this.frame) return;
    this.frame = this.anchor.view.requestAnimationFrame(() => {
      this.frame = 0;
      this.position();
    });
  };

  private position(): void {
    if (!this.anchor) return;
    const { root, bubble, view, floating } = this.anchor;
    const styles = view.getComputedStyle(root);
    const gap = Number.parseFloat(styles.columnGap) || 4;
    const bounds = viewportBounds(view, gap * 2);
    const area = Math.max(1, bounds.right - bounds.left);
    bubble.style.maxInlineSize = `min(calc(var(--aui-space-6, 32px) * 9), ${area}px)`;
    const anchor = root.getBoundingClientRect();
    const rtl = styles.direction === 'rtl';
    const position = bubblePosition(anchor, bubble.getBoundingClientRect(), bounds, preferredSide(this.placement(), rtl), gap, rtl);
    bubble.setAttribute('data-positioned', '');
    bubble.style.left = `${position.left - (floating ? 0 : anchor.left)}px`;
    bubble.style.top = `${position.top - (floating ? 0 : anchor.top)}px`;
  }
}
