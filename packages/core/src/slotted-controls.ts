import { css, unsafeCSS, type CSSResult } from 'lit';
import styles from './slotted-controls.css?inline';

/**
 * The shape a HOST-SUPPLIED control takes inside a library container.
 *
 * Four components project a raw `<button>` into an `actions` slot — Dialog,
 * PageHeader, ActionCard and ApprovalCard — and before this existed there was
 * no `::slotted(button)` rule anywhere in the catalog. Measured on the built
 * docs pages, all four rendered Chrome's default control: Arial,
 * `rgb(240, 240, 240)`, `2px outset` black, `0` radius, 21px tall — including
 * the Approve/Decline pair of a production-deploy approval, which is the
 * highest-stakes control the library ships.
 *
 * Adopted rather than copied so the four cannot drift, in the same way
 * `stateStyles` is. Everything sits at `::slotted()`'s own low specificity and
 * nothing is `!important`: a container should give an unstyled control the
 * system's shape and lose to the host the moment the host has an opinion.
 *
 * The recipe is the OUTLINE rung of `button.css`, not the solid one — a
 * host-supplied control beside a library primary is a secondary by default, and
 * promoting every projected button to primary would make the host's emphasis
 * decision for it. A host that wants solid reaches for `aui-button`.
 *
 * Scoped to `.actions`, so it reaches an action row and not a body slot: a
 * container that restyled every projected button anywhere inside it would be
 * reaching further than it can defend.
 *
 * ### Fallbacks are the catalog's PREVAILING values, not `TOKEN_DEFAULTS`'
 *
 * `fallback-agreement.test.ts` requires ONE fallback per token across the
 * component layer, and 78 files already say `system-ui` for
 * `--aui-font-sans`. Writing the contract's own default here made this file
 * the single disagreeing one and turned the guard red — correctly.
 * `--aui-state-hover` has no other consumer yet, so the value here sets the
 * convention rather than joining one.
 *
 * `--aui-text-disabled` and `--aui-surface-disabled` do NOT exist; audit
 * finding 14 proposes them. The recipe guard caught me writing them as if they
 * had landed, so disabled uses `--aui-opacity-disabled` and inherits finding
 * 14's weakness rather than papering over it here.
 *
 * ### Why the prose is HERE and the stylesheet has none
 *
 * Adopting this first put Dialog 226 bytes over its 12 KiB primitive budget,
 * and both escapes are closed on purpose: `measure-bundle.ts` calls raising
 * `BUDGET_BYTES` "the weakening this repo keeps refusing", and the `BLOCKS`
 * class is for entries composing other catalog entries, which Dialog does not.
 *
 * I first pared real declarations away to fit — and the bundle got BIGGER, by
 * 243 bytes, because that edit also grew the stylesheet's comment. Measured:
 * stripping the comments alone brought Dialog under the ceiling with every
 * declaration restored. **CSS comments in a `?inline` sheet ship to every
 * consumer that adopts it; TypeScript doc comments are stripped by minify.**
 * So the reasoning lives in this file, where it costs nothing, and
 * `slotted-controls.css` carries rules only.
 */
export const slottedControls: CSSResult = css`${unsafeCSS(styles)}`;
