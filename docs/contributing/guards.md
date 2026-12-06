# Guards

For maintainers changing or adding a guard. The guards are ordinary Vitest
suites in [`tools/guards/`](../../tools/guards) that run inside `pnpm test`, so
a raw colour, a missing designed state or an oversized component fails
continuous integration the same way a broken test does. Component authors want
the rule list in [Components: guards](../components/guards.md); this page
is about how the suites are built and how to add one that holds up.

## Every suite

The directory is the list: twenty-six suites as of this writing, each named
for the rule it holds. The rule each one enforces, grouped by what it
protects, is on [Components: guards](../components/guards.md); this page does
not repeat that table.

## Shared machinery

| File | Provides |
|---|---|
| `source-scan.ts` | `REPO_ROOT`, `readText`, `collectFiles`, `stripVarExpressions`, `findCssDeclarations`. |
| `load-real-components.ts` | Imports every real component module for its registration side effect, so `getCatalog()` is never vacuous. |
| `a11y-harness.ts` | `mountEntry`, `focusableWithin`, `isRovingCompositeMember`, and `DISABLED_AXE_RULES`. |
| `variants.ts` | `enumValuesOf`, `propVariants`, `entryVariants`, `VARIANT_CAP`. |
| `manifest-predicates.ts` | The catalog predicates the conformance, state and personalization guards share. |
| `measure-bundle.ts` | `measureComponents`, `BUDGET_BYTES`, `BLOCK_BUDGET_BYTES`, `BLOCKS`, `budgetFor`. |
| `catalog-snapshot.ts` + `.json` | The snapshot writer and the committed baseline. |
| `catalog-compatibility.ts` | `findBreakingChanges` over two snapshots. |
| `protocol-isolation.ts` | `PROTOCOL_TOKENS`, `findProtocolLeaks`, `isAllowedPath`. |

## Adding a guard

1. **Name the defect first.** Write the header comment as the case for the
   guard: what shipped, what stayed silent, and what the guard would have
   caught. Every suite here reads that way, and it is what stops a later reader
   from weakening the rule to make a run pass.
2. **Make it manifest-driven.** Derive the sweep from the registered catalog or
   from a directory read, never a hand-written list. A hardcoded count breaks on
   every component added, and the obvious fix — raise the number — is
   indistinguishable from a component silently going unmeasured.
3. **Prove non-vacuity.** No gate may pass for lack of anything to disagree
   with. Assert that the sweep found components, files or pairs before
   asserting they are clean.
4. **Unit-test the detector on strings.** Several suites export their predicate
   and drive it with literal inputs alongside the real sweep, so the detector is
   proven to discriminate even when the catalog happens to be clean.
5. **Assert an allowlist in both directions.** Nothing outside the list may
   violate the rule, and every entry on the list must still violate it.
   Otherwise the list rots into permanent tolerance.
6. **Strip before you scan.** Comments are prose and a `var()` fallback is
   mandated, not a violation; scanning them raw is how a guard rejects its own
   generator's output or flags the explanation of a fix.

### The false-positive lesson

`adapters.test.ts` twice declines to verify something it could only verify with
real CSS parsing: whether a `calc()` wrapper applies a personalization
multiplier correctly, and whether an adapter's arithmetic is right. Both are
left to review, and the comments say why — that fiddliness "produced this
plan's three prior false-positive guards". A guard that fires on correct code
gets weakened within a week, and a weakened guard is worse than none, because
it still looks like coverage. Prefer a narrow presence check that catches the
mistake that actually happened over a broad check that needs a parser to be
right.

## Related

- [Components: guards](../components/guards.md) — the author-facing rule list.
- [Gates](gates.md) — where the guards run.
- [Tokens: the cascade](../tokens/cascade.md) — the token rules several guards enforce.
- [Visual regression](visual-regression.md) — the checks that need a browser.
