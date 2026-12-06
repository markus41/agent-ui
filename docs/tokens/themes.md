# Themes and palettes

Read this if you are choosing which theme a surface renders in, or building a
component that needs to appear in more than one colour. Themes re-point the
whole token set for a subtree; palettes re-point eight colour roles inside it.
Both are attributes, and neither requires a component variant.

## The four selectable themes

A consuming product writes one of four values into `data-theme` on the element
that owns the surface. `root.css` also declares a base rule with no theme
attribute at all; that untagged set is the library's own default and is
deliberately not one of the product palettes.

| `data-theme` | `color-scheme` | Base surface | Raised surface | Body text |
|---|---|---|---|---|
| *(none — the base rule)* | `dark` on `:root` | `#060b14` | `#0b1521` | `#f7f9fc` |
| `light` | `light` | `#faf6ef` | `#ffffff` | `#1d2a3a` |
| `dark` | `dark` | `#14181f` | `#1a202a` | `#f2ede3` |
| `truedark` | `dark` | `#000000` | `#141414` | `#e5e5e5` |
| `system`, OS prefers dark or no preference | `light dark` | *(inherits the base rule — `#060b14` / `#0b1521` / `#f7f9fc`)* | | |
| `system`, OS prefers light | `light dark` | `#faf6ef` | `#ffffff` | `#1d2a3a` |

A theme block restates only what it changes: surfaces, text, lines, the status
roles, the focus ring and the eight palette roles. `light` and `truedark` also
restate the four shadow tokens that carry a colour; `dark` inherits the base
rule's shadow set instead. `--aui-shadow-ring` is never restated, because it
resolves through `--aui-line-strong` and follows whatever hairline the theme
declares.

## `system` follows the OS (U-162)

`data-theme='system'` means what it says: the surface follows the operating
system's `prefers-color-scheme`, live, with no script required. `root.css`
does this with two rules:

```css
[data-theme='system'] { color-scheme: light dark; }

@media (prefers-color-scheme: light) {
  [data-theme='system'] { /* every token [data-theme='light'] declares, copied */ }
}
```

The plain rule is what makes **dark** the default — the base rule's own
values apply whenever the OS prefers dark, or states no preference at all,
because the media query above is what redirects the light half only when the
OS explicitly asks for it. The media block is a hand-authored,
token-for-token copy of the `[data-theme='light']` block, because most themed
tokens are plain literals rather than `light-dark()` pairs (see below) — there
is no CSS mechanism that says "use this other selector's declarations here."
`tools/guards/system-theme.test.ts` is what keeps that copy honest: it parses
both blocks and fails on any name or value that differs, so a light-theme edit
that forgets its system counterpart is a red test, not a silent drift.

**To test it**: open any page with `data-theme="system"` on the root, and
toggle the OS-level light/dark switch (or, in a browser devtools rendering
panel, override `prefers-color-scheme`) — the surface repaints without a
reload. `docs-site`'s theme picker exercises the same path; see the note on
`runtime.js` below.

### Why `color-scheme` alone was not enough

CSS `light-dark()` reads `color-scheme`, not `data-theme`, so pairs written as
`light-dark(a, b)` — the accent-as-text token, both focus rings — do resolve
correctly from `color-scheme: light dark` alone, no media query needed for
those three. The bug this backlog item fixes is that **almost nothing else in
the base rule is a `light-dark()` pair** — surfaces, plain text, the status
roles, the series, the shadows and seven of the eight palette roles are all
literal values tuned for the dark ground. `color-scheme` cannot repaint a
literal; only a real selector match can. `system` therefore rendered dark
regardless of the OS for everything but those three pairs, which is exactly
the U-162 bug. The media-query copy above is what actually repaints the rest.

Guards pin all three pieces: every selectable theme name must appear in some
`color-scheme` rule; `system`'s plain rule must declare both schemes; and the
system-light media block must be declaration-identical to `[data-theme=
'light']`.

## Contrast inside a theme

A separate guard measures the shipped themes rather than the defaults. It reads
each `[data-theme='…']` block, takes the eight text-capable tokens — `--aui-text`,
`-soft`, `-muted`, `--aui-color-primary-text`, `-success`, `-danger`,
`-warning-text`, `-info` — and requires each to clear 4.5:1 against both opaque
surfaces that theme paints. There is no exception path.

`--aui-color-warning` is excluded on purpose. It is a fill role, judged as a
dot, badge or border against its own area; on the light parchment ground it
measures far below AA as words. The legible text weight is a separate token,
`--aui-color-warning-text`, and that one is measured. `success`, `danger` and
`info` need no such split — their fill values already clear AA as text on every
shipped ground.

## Palettes

`root.css` also ships five `[data-palette='…']` blocks — `primary`, `success`,
`danger`, `warning`, `info` — each re-pointing the same eight roles:

| Role | What it paints |
|---|---|
| `--aui-palette-solid` | The solid fill. |
| `--aui-palette-contrast` | Text on that fill. |
| `--aui-palette-fg` | The palette colour used as text on a normal surface. |
| `--aui-palette-subtle` | The lightest tinted ground. |
| `--aui-palette-muted` | A tinted ground one step up. |
| `--aui-palette-emphasized` | The strongest tinted ground. |
| `--aui-palette-border` | The border colour. |
| `--aui-palette-focus-ring` | The focus ring inside the subtree. |

A component authored against these roles never learns which palette it was
handed, which is what stops status pill, callout, badge and alert from being
four near-identical components. The tinted steps are derived from the role
colour with `color-mix` at 10%, 18%, 28% and 42%, so a tenant accent change
re-derives the ladder instead of stranding literals. The solid and contrast
pair stays explicit, because contrast is a legibility guarantee and must not be
computed by accident. `warning`'s `fg` points at `--aui-color-warning-text`
for the fill-versus-text reason above; `primary`'s points at
`--aui-color-primary-text`.

There is no `[data-palette='neutral']` block. Neutral is the base rule, so an
element that opted into no palette still resolves all eight roles. A component
that offers a `neutral` tone therefore removes the attribute rather than
setting it.

Palette rules live in the document tree, so a component sets `data-palette` on
its own host element, not on a node inside its shadow root: a document-tree
rule cannot match a shadow node. Custom properties inherit across shadow
boundaries, so the attribute on any ancestor re-colours the whole subtree
below it.

Two guards keep this honest: every palette block must define all eight roles
(an omitted role would silently inherit the neutral value) and nothing else,
and no palette may be named for a hue.

## Related

- [The cascade](cascade.md) — which element the theme attribute belongs on.
- [Token reference](token-reference.md) — the base-rule default of every token a theme overrides.
- [Contrast](contrast.md) — the helpers the contrast guards are built from.
- [Components](../components/README.md) — how a component reflects a tone to `data-palette`.
