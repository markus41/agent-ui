import { render } from 'lit';
import type { CatalogEntry } from '@ahling_dev/agent-ui-core';
import { previewPayload } from '../preview-payload.js';

/**
 * Rules jsdom cannot evaluate, disabled by name with the reason and the
 * alternative coverage.
 *
 * Never lower the severity threshold instead of listing rules here. A
 * threshold silently drops whole categories; this list is one line per
 * exclusion, and it shows up in a diff when it grows.
 *
 * - color-contrast: needs rendered pixels. Covered structurally instead by
 *   packages/tokens/src/contrast.ts (a proven WCAG derivation), enforced by
 *   tools/guards/contrast.test.ts, plus the token-coverage guard forbidding
 *   raw colours in components.
 * - target-size: needs a real box model. Deferred to the visual-regression
 *   gate, which runs real browsers.
 *
 * NOT on this list, and worth stating because it looks like it should be:
 * `non-text-contrast` (WCAG 1.4.11). axe-core 4.13.0 ships NO rule by that
 * name -- `axe.run` rejects it with "unknown rule" -- so it was never running
 * here vacuously; it was not running anywhere. It is enforced instead by
 * tools/guards/non-text-contrast.test.ts (the token values) and
 * tools/visual/non-text-contrast.spec.ts (the rendered borders). See
 * tools/visual/layout-rules.ts for the measurement and what to do if a future
 * axe-core adds the rule.
 */
export const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

export type MountedSurface = {
  readonly element: HTMLElement;
  readonly root: ShadowRoot;
  cleanup(): void;
};

/**
 * Mounts an entry through its OWN catalog render function, not by hand.
 *
 * Hand-writing the element for each component would make this a per-component
 * fixture -- the exact per-component opt-in spec §10 forbids -- and would test
 * markup nobody ships. Going through `entry.render` means the gate checks the
 * same output a declarative consumer receives.
 *
 * Props come from `previewPayload(entry)`, not `{ state }` alone. A
 * `{ state }`-only mount leaves every optional array/object prop at its
 * empty default -- DataGrid's selection checkbox, Chart's plotted SVG, and
 * similar data-bearing markup never enter the DOM, so the sweep only ever
 * checked each component's always-present state-copy chrome. A manifest preview
 * can carry correlated, multi-item data that a Zod schema cannot infer; entries
 * without one fall back to the original `samplePayload`. `state` is applied
 * last so it always wins over whichever source generated that key.
 *
 * The optional third argument lets a caller supply its own props — a
 * `entryVariants` combination, for instance — instead of the default preview
 * instance. `state` still wins last in both branches, so a
 * sweep over variants never has to also carry `state` through every
 * combination by hand.
 */
export async function mountEntry(
  entry: CatalogEntry,
  state: string,
  props?: Record<string, unknown>,
): Promise<MountedSurface> {
  const container = document.createElement('div');
  document.body.append(container);

  const mergedProps = props ? { ...props, state } : { ...previewPayload(entry), state };

  render(
    entry.render({
      props: mergedProps,
      children: () => null,
      dispatch: () => undefined,
    }) as never,
    container,
  );

  const element = container.firstElementChild as HTMLElement | null;
  if (!element) {
    throw new Error(
      `${entry.name} rendered no element for state "${state}". ` +
        'A gate over an empty container passes vacuously.',
    );
  }

  // Lit renders the element synchronously but its shadow root populates only
  // on the element's first update, which Lit schedules as a microtask.
  // `requestUpdate()` alone does not flush it before the caller reads
  // `shadowRoot` -- verified empirically: without this await, every mounted
  // component's shadow root is just `<style></style>`, and axe reports zero
  // violations against it for the wrong reason (nothing is there to check,
  // not because the component is accessible). Awaiting `updateComplete` is
  // what actually flushes the render before axe runs.
  const litElement = element as HTMLElement & {
    updateComplete?: Promise<unknown>;
    shadowRoot: ShadowRoot | null;
  };
  if (litElement.updateComplete) {
    await litElement.updateComplete;
  }

  const root = litElement.shadowRoot;
  if (!root) {
    throw new Error(`${entry.name} has no shadow root after render. axe would inspect nothing.`);
  }

  return {
    element,
    root,
    cleanup: () => container.remove(),
  };
}

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * Every element a keyboard user can reach, in DOM order.
 *
 * Queries the shadow root directly rather than the light DOM: these components
 * put their controls inside the shadow boundary, and a query that stopped at
 * the host would find nothing and report a clean pass over an empty set.
 */
export function focusableWithin(root: ShadowRoot | HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
}

/**
 * The WAI-ARIA composite widgets whose members share ONE tab stop.
 *
 * Deliberately excludes `group`. A `role="group"` of checkboxes does NOT rove
 * — each checkbox is its own tab stop, which is the native behaviour and what
 * a person expects — so admitting it here would turn the exemption below into
 * a way to hide any control inside a generic wrapper.
 */
export const ROVING_COMPOSITE_ROLES = [
  'radiogroup',
  'listbox',
  'menu',
  'menubar',
  'tablist',
  'toolbar',
  'tree',
  'grid',
] as const;

const ROVING_COMPOSITE_SELECTOR = ROVING_COMPOSITE_ROLES.map((role) => `[role="${role}"]`).join(',');

/**
 * Whether `tabindex="-1"` on this element is the roving-tab-index pattern
 * rather than a control removed from the keyboard.
 *
 * A radiogroup is one tab stop, not one per option: Tab enters the group and
 * arrow keys move within it, so every member but one carries `tabindex="-1"`
 * BY DESIGN. The exemption is deliberately narrow — it holds only while the
 * composite keeps EXACTLY ONE member at `tabindex="0"`. Zero means the whole
 * group is unreachable by Tab (the real defect a roving index introduces, and
 * the one this exemption must not launder); more than one means it is not a
 * roving composite at all, and the `-1` really is a control taken out of the
 * tab order.
 */
export function isRovingCompositeMember(node: Element): boolean {
  const composite = node.closest(ROVING_COMPOSITE_SELECTOR);
  if (!composite || composite === node) return false;
  return composite.querySelectorAll('[tabindex="0"]').length === 1;
}
