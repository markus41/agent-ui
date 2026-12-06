import { css, unsafeCSS, type CSSResult } from 'lit';
import styles from './state-styles.css?inline';

/**
 * The shared visual language for the five designed non-ready states.
 *
 * ### Why this file exists
 *
 * Every component rendered its five non-ready states as the same three lines
 * of text — title, detail, action — with no shape, no motion and no tone. The
 * result is that `loading` and `empty` are indistinguishable at a glance,
 * `streaming` shows nothing moving while something is very much moving, and
 * `error` and `offline` are the same grey block with different words. A person
 * has to READ a state to know which one they are in, which is exactly the work
 * a designed state exists to save them.
 *
 * So the states are given shape here, once, rather than eighty times:
 *
 * | Kind | Tone | Shape |
 * |---|---|---|
 * | `loading` | quiet — muted text, no glyph | a shimmering skeleton silhouette above the copy |
 * | `streaming` | live — the accent role | three pulsing dots beside the copy |
 * | `empty` | soft — a hairlined tile | a glyph, and the action in primary text |
 * | `error` | danger | a hairline and a color-mix tint, title and glyph in danger |
 * | `offline` | warning | the same treatment in warning, plus a stale marker |
 *
 * ### Why the block's own selectors are qualified with `[data-kind]`
 *
 * A component's own stylesheet is appended AFTER this one (`static styles =
 * [stateStyles, ownSheet]`), so at equal specificity the component wins. Sixty
 * of them declared a plain `.state` rule setting `display: flex` and
 * `flex-direction: column`, which would silently defeat every layout rule
 * below. `.state[data-kind]` is (0,2,0) against their (0,1,0) — it outranks
 * the shared default a component inherited without ever outranking a rule the
 * component wrote ON PURPOSE about its own block, which always carries the
 * same `[data-kind='…']` qualifier or higher. `renderStateBlock` always emits
 * `data-kind`, so the attribute is never absent on a real state block.
 *
 * Three consequences worth stating:
 *
 *  - `flex-direction: row` is DECLARED rather than left to the initial value,
 *    because that inherited `flex-direction: column` is exactly the rule the
 *    glyph column has to outrank.
 *  - `align-items` is deliberately NOT declared, so the four components that
 *    centre their own state block keep doing so.
 *  - `.state[data-kind][hidden]` is (0,3,0), so a component that composes its
 *    block beside its body and toggles it with `?hidden` still hides it,
 *    whichever sheet is read last.
 *
 * The INNER rules (`.state-title`, `.state-detail`, `.state-action`) are
 * deliberately UNqualified (0,1,0). A component that wrote its own
 * `.state-title` variant — four did, for an `overflow-wrap` or an extra colour
 * — is later in the cascade and therefore still wins. That is the intended
 * split: the shared sheet supplies the default, and a component overrides it
 * without having to escalate.
 *
 * ### Motion
 *
 * Durations and easings come only from `--aui-dur-*` / `--aui-ease-*`, and
 * the token layer flattens every duration to `0ms` under
 * `prefers-reduced-motion: reduce` (`packages/tokens/src/root.css`). That is
 * enough for a transition and not enough for an `@keyframes` animation, whose
 * `animation-name` keeps running at zero duration — so all three animations
 * here are ALSO switched off explicitly in the reduced-motion block at the
 * end, and each leaves a static, meaningful resting frame behind rather than
 * freezing mid-sweep: the dots stay lit, the skeleton stays a solid bar, the
 * block is simply already there.
 *
 * The `.state-dots` stagger uses `--aui-dur-fast` and `--aui-dur-base` as
 * `animation-delay`, so the three dots read as one travelling wave rather than
 * a single blinking bar — and the offsets are motion tokens, not typed numbers.
 *
 * ### The pieces
 *
 *  - `.state-glyph` — the lead slot for every kind but `loading`: one tiny
 *    mark in `currentColor`, so the kind's tone colours it without a second
 *    rule per kind.
 *  - `.state-skeleton` — the same slot when the kind is `loading`, but a
 *    full-width column, because a silhouette is the shape of the layout that
 *    is coming and a 24px square is not.
 *  - `.state-text` — title, detail, and the action button.
 *  - `.state-stale` — the offline marker. It carries no words on purpose: the
 *    component's own offline copy is the sentence, and inventing a second one
 *    here would put the base class's voice into eighty components. It is a
 *    warning-toned dot that stays visible when the block is composed beside
 *    live content, which is the one case where the tint alone is easy to miss.
 *  - `.sk-line` / `.sk-block` / `.sk-circle` / `.sk-row` — the primitives a
 *    `renderLoading()` override builds its silhouette from. Each is a SOLID
 *    fill that breathes, not a gradient swept across a transparent one: a
 *    browser that refuses the animation still shows a placeholder rather than
 *    a gap where content will be, which is the property `aui-skeleton`'s own
 *    reduced-motion block goes out of its way to restore. The breathing reuses
 *    `aui-state-pulse` rather than declaring a third set of keyframes —
 *    measured: the swept-gradient form of this cost 115 bytes gzipped in all
 *    eighty bundles and put `list-row` over the 12 KB ceiling on its own.
 *
 * The action is a real `<button>` reset to look like the text link it
 * replaced, so adopting it moves no pixels a reader would notice while making
 * it reachable by keyboard and able to report what a person did.
 *
 * Forced colours suppress author gradients and background fills, which would
 * erase the skeleton and the stale dot entirely; the block at the end restores
 * both. The glyph and the dots need nothing there — they paint in
 * `currentColor`, which forced colours already maps to `CanvasText`.
 *
 * ### Why the rules live in a `.css` file
 *
 * Two reasons, and neither is taste.
 *
 * A `css` template literal in a `.ts` file is UNLAYERED, because the one
 * transform that puts component CSS into `@layer aui.components` runs where
 * a stylesheet's TEXT enters a bundle (`scripts/css-layer.mts`). Unlayered CSS
 * beats every layer, so a shared sheet written as a template would outrank all
 * eighty component stylesheets on every property it declares, whatever their
 * specificity and whatever order they were adopted in — and the "a component
 * overrides it without escalating" split above would be a claim that is true
 * in a test and false in a build. As a `.css` file it goes through the same
 * loader as the components and lands in the same layer, where adoption order
 * ([stateStyles, ownSheet]) settles a tie the way this file says it does.
 *
 * The same loader also drops the comments on the way in, so the rules can be
 * commented where they are written. The prose above is still the commentary
 * for the shape of the thing; the file itself explains the individual rules.
 */
export const stateStyles: CSSResult = css`${unsafeCSS(styles)}`;
