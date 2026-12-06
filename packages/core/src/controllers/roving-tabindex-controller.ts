import type { ReactiveControllerHost } from 'lit';
import { horizontalArrowStep } from '../keyboard-navigation.js';

/** A composite widget's traversal axis, which decides WHICH arrows it owns. */
export type RovingOrientation = 'vertical' | 'horizontal';

export type RovingTabindexHost = ReactiveControllerHost & Element;

export interface RovingTabindexOptions {
  /**
   * Which arrows this composite answers. The other pair is left alone on
   * purpose: in a vertical menu the horizontal arrows belong to whatever
   * contains it, and in a horizontal tablist the vertical arrows belong to
   * whatever the panel contains. A composite that swallowed both would take
   * keys away from its container and nothing would say so.
   */
  readonly orientation: RovingOrientation;
}

/**
 * The index arithmetic behind a single roving tab stop.
 *
 * ### What this owns, and what it deliberately does not
 *
 * It owns the parts `aui-menu` and `aui-tabs` had written twice: the
 * key-to-target map, the wrap at both ends, the clamp into the current
 * collection, and the `preventDefault()` that stops Home/End and the arrows
 * scrolling the page out from under a list a person is walking.
 *
 * It owns NO reactive state, and that is the load-bearing decision rather than
 * a simplification. The two consumers keep the index in genuinely different
 * places: `aui-menu` holds its own `@state() activeIndex`, while `aui-tabs`
 * derives the index from the host-controlled `current` id and stores nothing.
 * A controller that owned the index would fit the first and could not express
 * the second. Worse, moving a `@state()` mutation behind a controller's
 * `requestUpdate()` can change how many update cycles a host runs, and these
 * components render a `role="status"` live region — a changed update count is
 * how a refactor turns into a duplicate announcement (this repo's issue #96).
 * Owning no state is what makes the update count provably identical.
 *
 * ### Why it is not registered with `addController`
 *
 * Holding no state and no subscription, it has nothing to do on connect,
 * disconnect or update — every `ReactiveController` hook would be empty.
 * `LocaleController` registers because it genuinely subscribes and must
 * unsubscribe (`locale-controller.ts:23-30`); `OverlayController` registers
 * because it retains a focus target it must drop on disconnect. Registering
 * this one would add lifecycle ceremony that does nothing, and Lit's own
 * `ReactiveController` type rejects a hookless implementation outright. It
 * takes the host because RTL resolution has to be asked of a real element.
 *
 * It also does not move focus or activate anything. Those differ by consumer
 * and must stay visible in the component: `aui-tabs` activates on move (the
 * APG's automatic-activation form, because arrowing past a view records
 * nothing), while `aui-menu` must NOT — every item there starts something,
 * so arrowing past "Delete workspace" running it would be the defect.
 */
export class RovingTabindexController {
  constructor(
    private readonly host: RovingTabindexHost,
    private readonly options: RovingTabindexOptions,
  ) {}

  /**
   * An index clamped into the current collection.
   *
   * A stored index and the collection can disagree — a host swapping the list
   * under an open menu is the ordinary case — and clamping rather than leaving
   * the stale value is what keeps the roving index honest. A composite with
   * ZERO members at `tabindex="0"` is one Tab cannot enter at all, which is
   * the real defect a roving index introduces.
   */
  clamp(index: number, count: number): number {
    if (count <= 0) return 0;
    return Math.min(Math.max(index, 0), count - 1);
  }

  /**
   * Where a navigation key should land, or `null` when the key is not this
   * composite's to answer.
   *
   * Calls `preventDefault()` exactly when it resolves a target, which is the
   * point both consumers had inlined: a handled key must not also scroll the
   * page, and an unhandled one must be left completely alone so the container
   * still sees it.
   */
  targetFor(event: KeyboardEvent, from: number, count: number): number | null {
    if (count <= 0) return null;

    const next = this.resolve(event, from, count);
    if (next === null) return null;

    event.preventDefault();
    return next;
  }

  private resolve(event: KeyboardEvent, from: number, count: number): number | null {
    const step = this.step(event.key);
    // Wrapping in both directions: stepping backwards off the first member
    // lands on the last, not nowhere.
    if (step !== null) return (from + step + count) % count;
    if (event.key === 'Home') return 0;
    if (event.key === 'End') return count - 1;
    return null;
  }

  /**
   * The DOM-order step this key represents, on this composite's axis only.
   *
   * The horizontal case reads direction from the HOST element, never from a
   * hardcoded sign: `horizontalArrowStep` resolves an inherited `dir` and the
   * computed style, so ArrowRight moves backwards in an RTL strip. Passing the
   * host through unchanged is what keeps that resolution pointing at the same
   * element it did before this logic moved.
   */
  private step(key: string): -1 | 1 | null {
    if (this.options.orientation === 'horizontal') {
      return horizontalArrowStep(this.host, key);
    }
    if (key === 'ArrowDown') return 1;
    if (key === 'ArrowUp') return -1;
    return null;
  }
}
