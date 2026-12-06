/**
 * Vite/Vitest's `?inline` query loads a stylesheet as a plain string rather
 * than injecting it into the document — see surface-shell.ts, and the
 * generator template at tools/generator/new-component.ts that emits the same
 * pattern for every future component. No ambient declaration for it existed
 * before Task 4, because `packages/core/src/components/` had no component
 * that imported a `.css` file and forced `tsc -b` to resolve one.
 */
declare module '*.css?inline' {
  const css: string;
  export default css;
}
