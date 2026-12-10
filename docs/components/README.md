# Components

The component catalog is `@ahling_dev/agent-ui-core`: Lit web components, one
protocol-neutral catalog describing them, and the guards that hold every
component to the same rules. This section is for anyone who consumes a
component from a page, authors a new one, or needs to know what a catalog
entry guarantees. It covers the browser-facing contract — properties, events,
CSS Shadow Parts, designed states, personalization, localization — and the
authoring workflow behind it. It does not cover the embedded MCP Apps widget
internals; `aui-surface-shell` is the one protocol-aware component, and its
host-facing behaviour is documented in
[`../mcp-apps/surface-shell.md`](../mcp-apps/surface-shell.md).

## You want to…

| You want to… | Page |
|---|---|
| Choose components and variants, compose a layout, and connect it to a host | [Compose an interface](usage-system.md) |
| Install the package and put a component on a page | [Using components](using-components.md) |
| Know what a catalog entry declares, and what derives from it | [The catalog](catalog.md) |
| Render loading, streaming, empty, error or offline correctly | [Designed states](states.md) |
| Choose live search or host-controlled commit/cancel editing | [TextInput](text-input.md) |
| Listen to a component's events or restyle part of its shadow tree | [Events and parts](events-and-parts.md) |
| Keep recognizable destination icons in controlled web or Effect navigation | [NavItem icons](nav-item.md) |
| Apply a person's preferences to a component | [Personalization](personalization.md) |
| Put a safety control in front of an action | [The consent boundary](consent-boundary.md) |
| Set locale, time zone, direction, or translate copy | [Localization](localization.md) |
| Know what accessibility a component already guarantees | [Accessibility](accessibility.md) |
| Add a new component to the catalog | [Authoring a component](authoring.md) |
| Browse or add an authored composition of the catalog | [Recipes](recipes.md) |
| Add safe icons, disclosure state, swatches, or type samples to actions and choices | [Rich choice controls](rich-choice-controls.md) |
| Adopt the agent message composer and its host contracts | [Prompt composer](prompt-composer.md) |
| Understand a guard failure, or run one guard | [Guards](guards.md) |
| Find out why a component is over budget | [Bundle budget](bundle-budget.md) |
| Pick a component for a tool, artifact or approval a run produced | [The catalog resolver](resolver.md) |

## The pages

1. [Using components](using-components.md) — install, the token prerequisite, subpath imports, and editor metadata.
2. [The catalog](catalog.md) — `defineComponent`, every field of a catalog entry, and the additive-compatibility rule.
3. [Designed states](states.md) — the five mandatory states plus `ready`, the copy rules, and the live regions.
4. [Events and parts](events-and-parts.md) — custom-event naming and detail typing, and the `::part()` contract.
5. [Personalization](personalization.md) — the per-component schema, who is allowed to set it, and how it meets the token axes.
6. [The consent boundary](consent-boundary.md) — which component may render a consent control, and why the others may not.
7. [Localization](localization.md) — locale context, direction, time zone, and `formatMessage`.
8. [Accessibility](accessibility.md) — what every component satisfies before it can ship.
9. [Authoring a component](authoring.md) — `pnpm new:component`, the three places a component must be listed, and what derives.
10. [Recipes](recipes.md) — `defineRecipe`, the file shape, `dist/recipes.json`, and the five guards.
11. [Guards](guards.md) — every guard file, the rule it enforces, and how to run it.
12. [Bundle budget](bundle-budget.md) — 12 KB gzipped per component, what is measured, and what is not.
13. [The catalog resolver](resolver.md) — keys to catalog entries, the `*` chain, and why it cannot be handed a renderer.
14. [Rich choice controls](rich-choice-controls.md) — controlled Button SVG, native action semantics, and bounded RadioGroup samples.
15. [Prompt composer](prompt-composer.md) — native control selectors, attachment and send-glyph slots, and declarative boundaries.

## Related

- [Design tokens](../tokens/README.md) — the `--aui-*` cascade every component reads.
- [Declarative mode (A2UI)](../a2ui/README.md) — the catalog rendered from a wire payload.
- [Embedded mode (MCP Apps)](../mcp-apps/README.md) — the `ui://` widget documents.
- [Documentation home](../README.md)
