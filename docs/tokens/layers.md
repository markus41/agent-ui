# Cascade layers

Read this if your application's own CSS has to win over this package's — an
app theme, a host shell, a design system you already ship. Everything the
packages ship is inside a named cascade layer, and **unlayered CSS wins over
every layer**, so an ordinary rule in your stylesheet beats ours regardless of
which file the browser loaded first.

## The published order

`root.css` states the order before it declares anything, so the order is a fact
of the stylesheet rather than of whatever sequence a bundler emits:

```css
@layer aui.tokens, aui.components;
```

| Layer | Holds | Declared in |
|---|---|---|
| `aui.tokens` | The whole `--aui-*` cascade — base rule, palettes, themes, deprecated aliases, the reduced-motion and forced-colors blocks. | `root.css`, wrapped by hand. |
| `aui.components` | Every component's shadow-root stylesheet. | Applied where the CSS text enters a bundle, which is also where its comments are dropped — see [How the wrapper is applied](#how-the-wrapper-is-applied). |

Later wins over earlier, so a component rule beats a token rule of equal
specificity. Nothing else in the package is layered.

## What wins

```mermaid
flowchart LR
  T[layer aui.tokens<br/>root.css] --> C[layer aui.components<br/>component stylesheets]
  C --> A[unlayered<br/>host adapters]
  A --> H[unlayered<br/>your own CSS]
  H --> I[inline style attribute]
```

Read left to right as increasing power at equal specificity and origin. Two
consequences are the point of the whole change:

- **Your CSS needs no trick.** An ordinary unlayered rule on your own selector
  overrides a token or a component declaration. No `!important`, no doubled
  selector, no arranging for your stylesheet to load last.
- **Specificity still applies inside a layer.** Layers order declarations
  *between* layers; within one, the usual rules decide. Layering does not let a
  weak selector beat a strong one in the same layer.

## Overriding from a host

Either shape works. Pick unlayered unless you already run a layered design
system.

```css
/* Unlayered — wins over every aui layer, whatever the load order. */
.aui-ui-root {
  --aui-color-primary: var(--app-accent);
}
```

```css
/* Layered — name your layer AFTER the published order, once, at the top of
   your entry stylesheet. Anything you then put in `host` beats both aui
   layers, and stays orderable against your own layers. */
@layer aui.tokens, aui.components, host;

@layer host {
  .aui-ui-root {
    --aui-color-primary: var(--app-accent);
  }
}
```

The second form is what a Tailwind v4 or Web Awesome consumer already does for
every third-party package. Restating the two aui layer names first is what
keeps their relative order intact; a bare `@layer host;` would leave the order
to whichever stylesheet the browser sees first.

## Retiring an override workaround

Before layers, a host rule that had to beat one of `root.css`'s `[data-theme]`
blocks tied it on specificity and lost on link order. Consumers broke the tie
by doubling the selector, by adding `!important`, or by arranging for their
stylesheet to load last. All three are now dead weight: the tie is decided by
layer, and unlayered wins.

```css
/* Before — the doubled attribute selector bought the point that broke the tie. */
.aui-ui-root[data-theme] { --aui-color-primary: var(--app-accent); }

/* After — one plain selector, no !important, any load order. */
.aui-ui-root { --aui-color-primary: var(--app-accent); }
```

Two things this does not change. A rule doubled to beat *another host rule*
keeps that contest, because layers order declarations between layers only; and
a rule that was doubled to beat a *more specific* package selector still needs
the specificity, since being unlayered settles the layer contest, not the
selector one. Drop the extra selector only where the rule it had to beat was
this package's.

Remove redundant specificity in the consuming repository after adopting the
layered package.

## Host adapters stay unlayered

[`adapters/a2ui.css`](../../packages/tokens/src/adapters/a2ui.css) and
[`adapters/mcp-apps.css`](../../packages/tokens/src/adapters/mcp-apps.css)
declare **no** layer, deliberately. An adapter's job is to let a host's own
variables win over this package's defaults, and unlayered is the only way that
holds whichever order the two stylesheets load in. A guard fails the gate if an
adapter ever gains an `@layer`.

## How the wrapper is applied

`root.css` carries its own `@layer aui.tokens { … }` because it is one
authored file. Component stylesheets are eighty files, so the wrapper is
applied where the CSS text enters a bundle rather than in each of them:
[`scripts/css-layer.mts`](../../scripts/css-layer.mts) holds one transform
behind one esbuild `onLoad` plugin, and every shipping build path reads the
stylesheets through it — the package build, the widget build, the visual
harness, the bundle-budget measurement. A component's `.css` source therefore
never writes `@layer` itself.

`packages/core/src/state-styles.css` — the shared visual language for the five
non-ready states, adopted by every entry as the first sheet in its
`static styles` — goes through the same loader for the same reason. It is the
one stylesheet the loader claims from outside a component directory: written as
a `css` template literal in TypeScript it would be unlayered, and unlayered
beats every layer, so a shared DEFAULT would have outranked all eighty
components' own state rules whatever their specificity.

Vitest is the single exemption. happy-dom's CSS parser drops every rule nested
inside an at-rule it does not know, so wrapping there would delete the
component CSS a test reads rather than layer it; the test path serves the
authored source, and both halves of that reasoning are pinned by a guard that
fails the day happy-dom learns the syntax.

The same loader also drops the stylesheet's comments on its way into a bundle.
A component stylesheet is inlined as a string, so no JS minifier touches it and
every comment would otherwise be downloaded by every consumer and charged
against the 12 KB per-component budget — 91 KB across the catalog, 43% of
`list-row.css`. Comments stay in the source, where they are for authors, and a
guard reading `packages/core/src` still sees all of them. The transform is
comment-only: no whitespace collapsing, no rule rewriting, so every declaration
a guard asserts on survives byte-identical.

## What the guards enforce

[`tools/guards/cascade-layers.test.ts`](../../tools/guards/cascade-layers.test.ts)
iterates the catalog through `getCatalog()`, so there is no per-component
opt-in to forget:

| Rule | Why |
|---|---|
| `root.css` states the order before any rule. | Otherwise the order is whatever a consumer's bundler emits. |
| No rule in `root.css` escapes `aui.tokens`. | An unlayered token rule would beat a host's ordinary override. |
| The loader claims every catalog component's stylesheet and wraps it exactly once. | Holds on any working tree; a component the path matcher stops claiming is caught without a build. |
| The loader also claims `packages/core/src/state-styles.css`. | The shared state stylesheet is adopted by all eighty entries. Unlayered it would beat every component's own state rules whatever their specificity — a default that cannot be overridden is not a default. |
| Every catalog component's built bundle opens `aui.components` exactly twice. | Its own stylesheet and the shared state one. One means a sheet escaped the loader and ships unlayered; three means a wrapper nested. Reads `packages/core/dist`, which `tsc -b` also writes, so build last — `pnpm gate` already does. |
| happy-dom still drops rules nested in a layer, and `vitest.config.ts` still registers no wrapper. | The test-path exemption is only correct while both hold. |
| No component source hand-writes `@layer`. | The wrapper has one source; two would nest. |
| No adapter declares `@layer`. | Unlayered is what makes a host adapter win. |
| No catalog stylesheet writes a comment delimiter inside a string or a `url()`. | The comment strip is a regex; this is the precondition that keeps it safe. |
| No built bundle carries a comment from its stylesheet. | Read from `dist`, so it reports what a consumer downloads, not what the transform claims. |

## Related

- [The cascade](cascade.md) — which element owns a token's value.
- [Host adapters](adapters.md) — why the adapters stay unlayered.
- [Themes and palettes](themes.md) — what a themed element switches.
- [Rules for component authors](rules.md) — the token rules the guards enforce.
