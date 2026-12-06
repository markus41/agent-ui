/**
 * The named cascade layers this package publishes, and the one place any build
 * path turns an authored component stylesheet into the text that ships: into
 * `aui.components`, and without its comments.
 *
 * `packages/tokens/src/root.css` states the order (`@layer aui.tokens,
 * aui.components;`) and wraps its own rules in `aui.tokens` by hand — it is
 * one authored file. Component stylesheets are eighty files that would each
 * have to remember the wrapper, so they are wrapped where their TEXT ENTERS A
 * BUNDLE instead: every shipping build path in this repo is esbuild reading
 * `<component>.css` as text, so one `onLoad` plugin covers the package build,
 * the widget build, the visual harness and the bundle-budget measurement,
 * rather than eighty files being edited.
 *
 * Vitest is the one loader deliberately left out: happy-dom's CSS parser drops
 * every rule nested inside an at-rule it does not know, so wrapping there would
 * delete the component CSS the tests read instead of layering it. See
 * `vitest.config.ts` and the exemption pinned in
 * tools/guards/cascade-layers.test.ts.
 *
 * Why layer at all: unlayered CSS beats every layer, so a host that needs to
 * override this package writes an ordinary rule. Before this, the desktop
 * adapter had to win a specificity tie by doubling a selector
 * (`.aui-ui-root[data-theme]`) because `[data-theme]` blocks tie on link
 * order. See docs/tokens/layers.md.
 */
/** The layer every component stylesheet ships in. */
export declare const COMPONENT_LAYER = "aui.components";
/** The layer `root.css` declares its token cascade in. */
export declare const TOKENS_LAYER = "aui.tokens";
/** The order statement `root.css` publishes, before any rule. */
export declare const LAYER_ORDER_STATEMENT = "@layer aui.tokens, aui.components;";
/** The exact opening line every wrapped component stylesheet carries. */
export declare const COMPONENT_LAYER_OPEN = "@layer aui.components {";
/**
 * True for a stylesheet this package ships inside `aui.components`: any
 * stylesheet in the component catalog's source tree, plus the shared state
 * stylesheet every one of them adopts.
 */
export declare function isComponentStylesheet(filePath: any): any;
/**
 * One component stylesheet, in `aui.components`.
 *
 * Idempotent: a source that already opens with the wrapper is returned
 * untouched, so a build path that gets the transform twice (a plugin plus an
 * already-wrapped input) cannot nest the layer inside itself and cannot break
 * the "exactly once" assertion in tools/guards/cascade-layers.test.ts.
 */
export declare function wrapInComponentLayer(css: any): any;
/**
 * One component stylesheet without its comments.
 *
 * A component stylesheet is loaded as TEXT and inlined into the bundle as a
 * string literal, so a JS minifier never touches its contents: every CSS
 * comment in it ships, to every consumer, in all eighty bundles and in the MCP
 * Apps widget document. Across the catalog that is 91 KB of prose written for the
 * next author — 43% of `list-row.css` alone — charged to the reader's download
 * and to the 12 KB per-component budget that decides what a component is
 * allowed to do.
 *
 * The comments stay where they were written. They are dropped where the text
 * ENTERS A BUNDLE, on the same path and for the same reason the layer wrapper
 * is applied there: the source is for authors, the bundle is for consumers.
 * Vitest keeps reading the authored file (see the plugin note below), so a
 * guard that scans a stylesheet still sees every word of it.
 *
 * Comment-only, deliberately — no whitespace collapsing, no rule rewriting. A
 * CSS minifier is a much larger claim about correctness than this needs to
 * make, and the declarations a guard asserts on must survive byte-identical.
 * The catalog has no comment delimiter inside a string or a `url()`, which
 * `tools/guards/cascade-layers.test.ts` holds true.
 */
export declare function stripCssComments(css: any): any;
/**
 * Collapse the whitespace a stylesheet ships with. Only whitespace moves:
 * runs become one space, and the space around `{`, `}` and `;` and after `:`
 * and `,` goes. Nothing before a `:` is touched, so a descendant `:host` or
 * `:where` keeps its combinator, and quoted strings are carried through
 * verbatim. Every component embeds the shared state sheet, so bytes saved
 * here are saved once per component a page loads.
 */
export declare function compactCss(css: any): any;
/**
 * esbuild: strip the comments from every component stylesheet loaded as text,
 * and wrap it in the component layer.
 *
 * Returns `loader: 'text'` explicitly rather than relying on the caller's
 * loader map, so the plugin is correct at a call site that forgets it. The
 * filter tolerates a `?inline` suffix because that is how the components
 * import their own CSS (Vite's convention, which esbuild resolves by stripping
 * the query).
 */
export declare function componentCssLayerPlugin(): {
    name: string;
    setup(build: any): void;
};
