# Design tokens

`@ahling_dev/agent-ui-tokens` is the design-token layer every Agent UI Kit agent surface
resolves against. It ships one stylesheet, `root.css`, that declares the
complete `--aui-*` vocabulary — 100 tokens, each with a literal default — plus
two optional host adapters, and a small TypeScript surface for contrast and
personalization. Components never paint a raw colour, duration or easing: they
read a token through `var()` with the contract value as a literal fallback, so a
component renders correctly even where the stylesheet never loaded. Themes,
palettes, host adapters and personal preferences all work by re-pointing the
same tokens, which is why one component can ship in three themes, five palettes
and two protocol hosts without a variant per combination.

## You want to…

| You want to… | Page |
|---|---|
| Load the stylesheet and override tokens on your own surface | [The cascade](cascade.md) |
| Make your application's own CSS win over the package's | [Cascade layers](layers.md) |
| Switch a surface to light, dark, true dark or the OS setting | [Themes and palettes](themes.md) |
| Look up a token's name, default and meaning | [Token reference](token-reference.md) |
| Let a person choose accent, density, text size or motion | [Personalization](personalization.md) |
| Map an A2UI or MCP Apps host's variables onto the tokens | [Host adapters](adapters.md) |
| Check that a chosen colour stays readable | [Contrast](contrast.md) |
| Author a component and pass the token guards | [Rules for component authors](rules.md) |

## The pages

1. [The cascade](cascade.md) — what `root.css` declares, where it declares it, and where a consumer may override.
2. [Cascade layers](layers.md) — the two published layers, the order, and how a host wins without `!important`.
3. [Themes and palettes](themes.md) — the four `data-theme` values, `color-scheme`, and the five `data-palette` role sets.
4. [Token reference](token-reference.md) — every public token, grouped as `contract.ts` groups them, with its default.
5. [Personalization](personalization.md) — the declared preference axes and the token overrides they produce.
6. [Host adapters](adapters.md) — the A2UI and MCP Apps mapping tables and the fallback rules a guard enforces.
7. [Contrast](contrast.md) — the exported helpers and the readability guarantees built on them.
8. [Rules for component authors](rules.md) — the token rules the guard suites enforce, and what each failure looks like.

## Related

- [Components](../components/README.md) — the catalog that consumes these tokens.
- [Contributing](../contributing/README.md) — the gates that run the token guards.
- [`packages/tokens/README.md`](../../packages/tokens/README.md) — the published package readme.
