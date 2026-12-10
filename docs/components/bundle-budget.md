# Bundle budget

For anyone whose component just failed `bundle-budget.test.ts`, and for anyone
deciding how much to put in one component. Each component has a hard gzipped
ceiling, because in embedded mode iframe weight is paid per widget. This page
answers "what number applies to me, what is being measured, and what do I do
about it?"

## The numbers

| Constant | Value | Applies to |
|---|---|---|
| `BUDGET_BYTES` | 12 KiB gzipped (`12 * 1024`) | Every component by default. |
| `BLOCK_BUDGET_BYTES` | 20 KiB gzipped (`20 * 1024`) | Entries named in `BLOCKS`. |
| `BLOCKS` | currently empty | The block allowance list. |

The block ceiling is a **class, not a raised number**. A block is assembled out
of other catalog entries and carries a richer schema, so it costs more by
construction; naming that class keeps the primitive ceiling exactly where it
was and puts every entry taking the allowance on a list a reviewer can read in a
diff. Raising `BUDGET_BYTES` would buy one component's pass by removing the
pressure from all eighty, which is the weakening this repository keeps refusing.
The guard asserts both constants and that they have not converged.

`BLOCKS` is empty today. `MembersTable` held the allowance and gave it back
once sibling entries stopped being inlined into the measurement; its own closure
is 6.8 KiB, well inside the primitive ceiling.

## What is measured

`measureComponent` in
[`../../tools/guards/measure-bundle.ts`](../../tools/guards/measure-bundle.ts)
bundles `packages/core/src/components/<name>/<name>.ts` with esbuild —
minified, ESM, CSS loaded as text — and gzips the output. Every entry is
measured exactly once per run and the result shared across the guard's
assertions.

Marked external, and therefore **not** counted:

- `lit` and `lit/*`
- `zod`
- `@ahling_dev/agent-ui-core/components/*` — sibling components

Siblings are external for the same reason the reachability guard mandates bare
specifiers: at run time a sibling loads as its own module and is not inlined.
Bundling it here would double-count the shared base inside the composing
component's number.

The exclusion is deliberately narrow. It covers `/components/*` only, never the
package root, so the core runtime a component genuinely ships — `defineComponent`,
`registerComponent`, the state base class, localization — keeps counting, and
the budget still fails closed on growth in the code the component actually
carries.

Counted, in practice: the component's own TypeScript, its inlined stylesheet,
its Zod schema, and its model-facing prose. That last one is real weight —
`MembersTable`'s description plus fifteen `.describe()` calls measured 8,447
bytes, and comments are stripped by minification while prose is not. Trimming
prose is rarely the fix, though: cutting 200 bytes of description moved almost
nothing.

## Why 12 KB, and what it is not

This is the **controlled and declarative consumer** measure. A host application
that already has `lit` in its own module graph pays for it once across every
component in the document, so it is not charged against any single component.

It is **not** an embedded widget's total weight. An MCP Apps widget is a
separate document in a separate iframe under `connect-src 'none'` — it cannot
fetch anything at run time, so `lit` and everything else is inlined into that
document's own bundle. That is a different per-document question, measured by
`tools/guards/widget-csp.test.ts`, which bundles the real embedded entry point
with `lit` inlined; Surface/Shell comes to 23.2 KiB gzipped there. Do not
compare the two numbers.

## When you are over

In order of preference:

1. Move shared logic into the core runtime or the state base class, where one
   copy serves every component, instead of repeating it per component.
2. Compose an existing sibling entry by its bare specifier rather than
   reimplementing it — that weight then belongs to the sibling.
3. Cut CSS. The stylesheet is inlined verbatim as text.
4. Split the component. Two entries with clear jobs beat one that needs an
   exemption.
5. Only then consider `BLOCKS`, and only if the entry really composes other
   catalog entries. The guard holds the list honest in both directions: a name
   that does not import from `@ahling_dev/agent-ui-core/components/` fails, and so
   does one that already fits the primitive budget — an entry that no longer
   needs the allowance must give it back.

## Related

- [Authoring a component](authoring.md) — sibling composition and the bare-specifier rule.
- [Guards](guards.md) — the rest of the suite.
- [Embedded mode (MCP Apps)](../mcp-apps/README.md) — the per-document weight this budget is not.
- [`tools/guards/measure-bundle.ts`](../../tools/guards/measure-bundle.ts)
