# The cascade

Read this if you are wiring the token stylesheet into an application, or
deciding where your own overrides belong. It answers one question: which
element owns the `--aui-*` values a component sees, and why that element is
almost never `:root` alone.

## What ships

The package exports one cascade stylesheet and two optional adapters:

```ts
import '@ahling_dev/agent-ui-tokens/root.css';
```

`root.css` declares the complete contract — every token in
[`contract.ts`](../../packages/tokens/src/contract.ts) — and nothing else.
A guard compares the two files token by token, so a value edited on one side
without the other fails the gate. Adapter stylesheets load after `root.css`;
see [Host adapters](adapters.md).

## Two rules, deliberately

[`root.css`](../../packages/tokens/src/root.css) is built from two kinds of
rule:

1. The base rule targets `:root, [data-theme]` and declares every token.
2. Each theme block overrides only the tokens that theme changes.

The base rule's selector list is the load-bearing part. A `var()` written
inside a custom property resolves at the element where that property is
**declared**, not where it is used. A base rule scoped to `:root` alone would
freeze every derived value at the root's own theme, and a themed descendant
would change nothing. Declaring the full set on the themed element too is what
makes per-surface theming work. Because every theme block also overrides only
what changes, a token's definition always exists locally before a host touches
it.

```mermaid
flowchart TB
    base["Base rule\n:root, [data-theme]\nevery token declared"]
    theme["Theme block\n[data-theme='dark'] etc.\nonly what the theme changes"]
    media["Accessibility media blocks\nprefers-reduced-motion · forced-colors"]
    adapter["Host adapter stylesheet\nmaps host variables inward"]
    boundary["Boundary element\n.aui-ui-root { --aui-*: … }"]
    shell["aui-surface-shell\n[data-brand-strength]\nre-declares the 11 derived tokens"]
    component["Component\nvar(--aui-x, literal fallback)"]
    base --> theme --> media --> adapter --> boundary --> shell --> component
    base -. "guard: contract.ts ⇔ root.css" .- component
```

Later rules win, and each layer restates only what it changes, so a token
always has a local definition before a host touches it and a literal fallback
after the host is gone.

## The boundary element

A consuming application marks one element as the agent-surface boundary and
declares its overrides there. The repository README uses the class
`aui-ui-root` for that element; the class is a convention, not a selector
`root.css` defines, and its only job is to give the override block somewhere to
live that is not `:root`:

```css
.aui-ui-root {
  --aui-color-primary-text: var(--app-accent-text-legible);
  --aui-fs-eyebrow: var(--fs-eyebrow);
  --aui-weight-eyebrow: var(--eyebrow-weight);
  --aui-tracking-eyebrow: var(--eyebrow-tracking);
}
```

A component test pins that documented bridge and asserts it is not written on
`:root`, for the reason above. Override only public `--aui-*` properties;
everything else in a component's shadow root is private.

That block needs no `!important`, no doubled selector and no arranging for it
to load after `root.css`: every rule this package ships sits in a named cascade
layer, and unlayered CSS wins over every layer. See
[Cascade layers](layers.md).

## Derived tokens on a branded shell

`aui-surface-shell` reflects its `brand-strength` property to
`data-brand-strength` on the host element. `root.css` gives that attribute a
rule of its own, and that rule deliberately does **not** restate the whole
token set — a complete block there would shadow host values and make the
`inherit-host` brand strength meaningless. It restates exactly the eleven
derived tokens: the five `--aui-fs-*` rungs and the six `--aui-space-*`
rungs. Those are `calc()` expressions over `--aui-text-scale` and
`--aui-density`, so they must be re-declared wherever a shell-local
multiplier should apply; a value inherited from `:root` would carry the root's
multipliers instead. A guard pins that list exactly.

## Literal fallbacks

Every `var(--aui-x, …)` in the component layer carries a literal fallback
copied from the contract, so a component still renders when the stylesheet is
absent or a host omits a variable. Two guards enforce it: one that a fallback
exists and names a real token, one that all sites agree on the same fallback.
The details, and the current allowed exception, are in
[Rules for component authors](rules.md).

## Accessibility overrides

Two media blocks re-declare tokens on the same `:root, [data-theme]` selector
list as the base rule:

| Media condition | What changes |
|---|---|
| `prefers-reduced-motion: reduce` | All four `--aui-dur-*` tokens become `0ms`. |
| `forced-colors: active` | `--aui-line-subtle` and `--aui-line-strong` become `CanvasText`; `--aui-focus-ring` becomes `Highlight`. |

A CSS animation whose duration comes from its own shorthand is not flattened by
zeroed duration tokens, so a component that declares `@keyframes` must also
declare its own reduced-motion block. That rule is guarded.

## Deprecated aliases

The file ends with a small block mapping five hue-named survivors onto their
role tokens, so an old consumer stylesheet still resolves. Components never
read them; see [Rules for component authors](rules.md).

## Related

- [Cascade layers](layers.md) — the layer this file's rules live in, and how a host's own CSS wins over them.
- [Themes and palettes](themes.md) — what the themed element switches.
- [Token reference](token-reference.md) — the names and defaults the base rule declares.
- [Host adapters](adapters.md) — stylesheets that map a host's variables inward.
- [Components](../components/README.md) — how a component consumes a token.
