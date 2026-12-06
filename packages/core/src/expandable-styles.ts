import { css, unsafeCSS, type CSSResult } from 'lit';
import styles from './expandable.css?inline';

/**
 * The expand control's recipe, ADOPTED by every surface that offers one.
 *
 * Separate from `expandable.ts` for a build reason rather than a design one:
 * that module is transpiled on its own (`scripts/build-packages.mts`) so every
 * component can import it as ONE shared runtime module instead of inlining the
 * contract eight times, and a standalone transpile cannot resolve a
 * `?inline` stylesheet — esbuild is not bundling there, so the import survives
 * into `dist` and fails at load. The stylesheet therefore travels the way
 * `slotted-controls.ts` does: bundled into each component that adopts it, from
 * one source file that cannot drift.
 */
export const expandControlStyles: CSSResult = css`${unsafeCSS(styles)}`;
