import { render } from 'lit';
import { getCatalog, type SurfaceState } from '@ahling_dev/agent-ui-core';
import { createA2UIRuntime, toA2UICatalog } from '@ahling_dev/agent-ui-a2ui';
import type { Recipe } from '../../packages/core/src/recipes/index.js';

/**
 * Mounts a recipe's PREVIEW variant (`recipe.variants[0]`) through the REAL
 * A2UI runtime, the same one `packages/a2ui` ships — not a second, hand-
 * rolled controlled-mode renderer. `recipe.a2ui` is derived from that same
 * variant's html (`packages/core/src/recipes/a2ui.ts`), so the two delivery
 * modes render byte-identical Lit templates for the same props; there is no
 * meaningful difference between them for accessibility or token purposes.
 * Reusing this ONE mount path for guards 2 (a2ui round-trip), 3 (axe per
 * state) and 4 (tokens per theme) is what keeps those guards proving the
 * SAME rendered output the a2ui round-trip guard already validated, instead
 * of a second, unverified rendering path each guard would otherwise invent
 * for itself.
 */

export type MountedRecipe = {
  readonly container: HTMLElement;
  readonly rendered: unknown;
  readonly errors: readonly { readonly message: string }[];
  cleanup(): void;
};

/**
 * Every mounted element's own `updateComplete`, awaited in a few passes.
 *
 * A single await (as `tools/guards/a11y-harness.ts`'s `mountEntry` does for
 * ONE component) is not enough for a composed tree: a parent's own first
 * render is a microtask, but a CHILD custom element created by that render
 * schedules its own first-render microtask only once it is actually
 * upgraded and connected, which can land one tick later. Repeating the
 * sweep until nothing is left pending flushes a tree of any depth without
 * hard-coding how deep recipes happen to nest today.
 */
async function flush(container: HTMLElement): Promise<void> {
  for (let pass = 0; pass < 6; pass += 1) {
    const pending = [...container.querySelectorAll('*')]
      .map((element) => (element as unknown as { updateComplete?: Promise<unknown> }).updateComplete)
      .filter((value): value is Promise<unknown> => typeof value?.then === 'function');
    if (pending.length === 0) return;
    await Promise.all(pending);
  }
}

/**
 * Mounts `recipe.variants[0]` via the real runtime.
 *
 * `stateOverride`, when given, replaces the `state` field of EVERY composed
 * component before rendering — the same technique `a11y.test.ts` already
 * uses per-entry (`mountEntry(entry, state, props)`): the recipe's own bound
 * data stays otherwise unchanged, and each component's own state-branch
 * rendering does the rest, exactly as it does for any other consumer that
 * sets `state` without also reshaping every other prop.
 */
export async function mountRecipe(recipe: Recipe, stateOverride?: SurfaceState): Promise<MountedRecipe> {
  const runtime = createA2UIRuntime({ catalog: toA2UICatalog(getCatalog()) });
  const createResult = runtime.apply(recipe.a2ui.createSurface);
  const updateMessage = recipe.a2ui.updateComponents as {
    readonly version: string;
    readonly updateComponents: {
      readonly surfaceId: string;
      readonly components: readonly Record<string, unknown>[];
    };
  };
  const components = stateOverride
    ? updateMessage.updateComponents.components.map((component) => ({ ...component, state: stateOverride }))
    : updateMessage.updateComponents.components;
  const updateResult = runtime.apply({
    ...updateMessage,
    updateComponents: { ...updateMessage.updateComponents, components },
  });

  const errors = runtime.getErrors();
  const container = document.createElement('div');
  document.body.append(container);

  if (createResult.ok && updateResult.ok) {
    const surfaceId = (recipe.a2ui.createSurface as { createSurface: { surfaceId: string } }).createSurface
      .surfaceId;
    const rendered = runtime.renderSurface(surfaceId);
    render(rendered as never, container);
    await flush(container);
    return { container, rendered, errors, cleanup: () => container.remove() };
  }
  return { container, rendered: undefined, errors, cleanup: () => container.remove() };
}

/** The distinct custom-element tag names actually present in a mounted container. */
export function mountedTagSet(container: HTMLElement): ReadonlySet<string> {
  return new Set(
    [...container.querySelectorAll('*')]
      .map((element) => element.tagName.toLowerCase())
      .filter((tag) => tag.startsWith('aui-')),
  );
}
