import { describe, it, expect } from 'vitest';
import type { DisplayMode } from './expandable.js';

/** What an expandable element exposes to this contract. */
export interface ExpandableElement extends HTMLElement {
  expandable: boolean;
  displayMode: DisplayMode;
  readonly shadowRoot: ShadowRoot | null;
}

/**
 * The expand contract, asserted once per surface that carries it.
 *
 * Eight components gained the same four behaviours in one change, and eight
 * hand-copied suites is eight places for one of them to quietly assert the
 * wrong thing — or to keep passing after the shared module stops emitting the
 * event. The bespoke parts of each surface (which control moves, what reflows)
 * stay in that component's own file; what is shared is asserted here.
 *
 * It is a `.test-helper.ts` rather than a `.test.ts` for the reason
 * `form-association.test-helper.ts` gives: vitest's `include` collects the
 * latter as suites, and a file of helpers has no tests of its own.
 */
export function describeExpandContract(options: {
  /** What the suite is called, e.g. "DeckBuilder". */
  readonly name: string;
  /** Mount the element, already `ready`, with the given expand props. */
  readonly mount: (props: {
    expandable?: boolean;
    displayMode?: DisplayMode;
  }) => Promise<ExpandableElement>;
  /** The accessible name the control is expected to carry after the verb. */
  readonly surfaceName: string;
  /**
   * The event this surface reports under. Passed rather than derived: the
   * point of asserting it per component is that the NAME is part of each
   * surface's public contract, and a helper that computed it would prove only
   * that it agrees with itself.
   */
  readonly eventName: string;
}): void {
  const control = (el: ExpandableElement): HTMLButtonElement | null =>
    el.shadowRoot?.querySelector<HTMLButtonElement>('.expand') ?? null;

  const requests = (el: ExpandableElement): unknown[] => {
    const seen: unknown[] = [];
    el.addEventListener(options.eventName, (event) =>
      seen.push((event as CustomEvent).detail),
    );
    return seen;
  };

  describe(`${options.name} on a canvas`, () => {
    it('offers no expand control until the host says it may', async () => {
      expect(control(await options.mount({}))).toBeNull();
      expect(control(await options.mount({ expandable: true }))).not.toBeNull();
    });

    it('asks for the canvas and does not resize itself', async () => {
      // The controlled shape: a host that refuses the request gets a surface
      // that stayed inline, never one disagreeing with its own host's state.
      const el = await options.mount({ expandable: true });
      const seen = requests(el);

      control(el)?.click();

      expect(seen).toEqual([{ mode: 'fullscreen' }]);
      expect(el.displayMode).toBe('inline');
    });

    it('asks to go back inline once the host has put it on a canvas', async () => {
      const el = await options.mount({ expandable: true, displayMode: 'fullscreen' });
      const seen = requests(el);

      control(el)?.click();

      expect(seen).toEqual([{ mode: 'inline' }]);
    });

    it('names what expands, not just the verb', async () => {
      const el = await options.mount({ expandable: true });
      expect(control(el)?.getAttribute('aria-label')).toBe(`Open canvas: ${options.surfaceName}`);
    });

    it('reflects the mode, because the reflow is CSS', async () => {
      const el = await options.mount({ displayMode: 'fullscreen' });
      expect(el.getAttribute('display-mode')).toBe('fullscreen');
    });
  });
}
