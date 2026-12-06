# docs-site

Live at <http://localhost:4173/> (program pages at the root, this catalog under `catalog/`).

The component-library documentation site, **generated from the catalog**.

```bash
pnpm docs:build          # builds the packages first, then the site
node docs-site/build.mts # site only, when the packages are already built
```

Output lands in `docs-site/dist/` (git-ignored by the root `dist/` rule).
Open `docs-site/dist/index.html` — it works off `file://` as well as off a
server, and makes no network request at runtime.

Run `pnpm docs:showcase` to open the live component gallery with the installation guide, starter and reference on the same local server.

## The one rule

Nothing on these pages is written down. Every component name, tag name, prop,
type, default, event, part, state and line of state copy is read out of the
library's own build outputs at build time. Add a component, a prop, an event
or a part and it appears on the next build; remove one and it disappears. A
hand-written props table is wrong the first time a prop changes, and that is
the whole reason to generate a docs site rather than write one.

## Where each fact comes from

The protocol-neutral catalog is authoritative. Runtime metadata enriches live
examples, while adapter metadata stays isolated and optional.

| Fact | Source |
|---|---|
| Tag name, `acceptsChildren`, props (`name`/`kind`/`required`/`description`), browser events (`browserName`/`description`/detail), component `description`, `parts`, and state copy | `packages/core/dist/catalog.json` |
| Preview payload, `personalization`, deprecation state | the registered catalog — `getCatalog()` after every built component module has been imported |
| The real HTML attribute behind each Lit property | `customElements.get(tag).elementProperties` |
| Controlled TypeScript parameters and events | `packages/core/dist/controlled.d.ts` |
| Token names and declared defaults, `DEPRECATED_ALIASES` | `TOKEN_DEFAULTS` in `packages/tokens/dist` |
| Token grouping and the rationale prose | the section comments in `packages/tokens/src/contract.ts` |
| Which palettes exist | the `[data-palette='…']` blocks in `packages/tokens/dist/root.css` |
| Every resolved token value on the page | `getComputedStyle` in the browser, read off the element that *uses* the token |

The same catalog generates both the browser reference and the scoped TypeScript bindings.

### Why a second source at all

Live examples need data that is intentionally not part of the wire contract:
curated preview payloads, actual Lit attribute mappings, and the registered
custom-element constructors. The registered catalog supplies those runtime
facts without turning the generic machine catalog into a browser
binding description.

### Why the registered catalog loads at all in Node

The built components call `customElements.define()` and construct
`CSSStyleSheet`s at module scope, so a bare Node process throws before any of
them register. `lib/catalog.mjs` installs happy-dom's globals first — the same
DOM the a11y guards and the catalog-snapshot generator already run the real
components under, so the docs read the catalog those guards assert against
rather than a second approximation of it. If that load fails for any reason
the build still succeeds: runtime-only fields degrade to `null` and the pages
say what is missing instead of crashing.

## Live examples

Every example is mounted in the browser from the real built components,
through each catalog entry's own `render()` — the same way
`tools/visual/page.ts` mounts them for the visual gate: `state` applied last,
one `aui-surface-shell` wrapper around every entry except SurfaceShell
itself, `updateComplete` awaited before anything reads the result. Baking a
snapshot of the markup into the page would produce documentation that keeps
rendering correctly after the component stops.

`client/runtime.ts` also drives the theme switcher (`[data-theme]`), the
per-example palette switcher (`[data-palette]`), the resolved-token readouts,
the event log, search, scroll-spy and the Preview/Code toggle. Everything
else is static: the props, event, state and token tables are all in the
generated HTML and readable with scripting off.

## Layout

```
docs-site/
  build.mjs              orchestrator; writes dist/
  lib/
    catalog.mjs          reads generic + runtime facts; isolates optional adapter metadata
    tokens.mts           TOKEN_DEFAULTS + contract.ts grouping + root.css palettes
    bundle.mts           esbuild browser bundle (settings inherited from tools/visual/page.ts)
    layout.mts           page shell: masthead, nav, content, TOC rail, footer
    pages.mts            component / tokens / index page bodies
    html.mts             escaping and table helpers
  client/runtime.ts      the only script the pages load
  styles/docs.css        page chrome, built entirely on --aui-* tokens
  dist/                  generated
```

The build is offline, deterministic and idempotent: same inputs, byte-identical
output, and `dist/` is emptied first so a component removed from the catalog
cannot leave a stale page behind.

## Design

The page chrome uses the library's own tokens and no others — `--aui-fs-*`
for the type ramp, `--aui-space-*` for rhythm, `--aui-surface-*` and
`--aui-line-*` for the surfaces, `--aui-dur-*`/`--aui-ease-*` for motion,
`--aui-focus-*` for focus. No literal colour, size, radius, duration or
easing appears in `styles/docs.css`; the handful of `--doc-*` properties are
compositions of tokens. If the system cannot dress its own documentation, the
system has a gap, and this is where it shows up first. There are no web fonts
and no external requests of any kind.

## The program site and GitHub Pages

`docs-site/program/build.mts` renders every Markdown page in the repository
(`README.md`, `SUPPORT.md`, `UPGRADING.md`, everything under `docs/`) into
`docs-site/dist-program/` in the same shell as the component pages, plus a
landing page. The site map is one module (`program/lib/site-map.mts`):
`docs/<section>/<page>.html` mirrors the repository's `docs/` tree,
`reference/` carries README, SUPPORT, UPGRADING and the third-party notices, and the
component docs are assembled beside it under `catalog/`. Every page carries a
primary section nav (Home, Docs, Catalog, Playground, Program) and a sidebar
scoped to its section. Markdown rendering (`program/lib/markdown.mjs`) rewrites
relative `.md` links between rendered pages and links into source to GitHub;
pages that are not documents live in `program/lib/pages/`. It is deterministic
and offline, and `docs-site/site.test.mts` proves it.

```bash
pnpm docs:site      # docs:build, then docs:program
pnpm docs:program   # program pages only, once the component docs are built
```

`.github/workflows/pages.yml` publishes the assembled site on every push to
`main`: the program pages at the root and the component docs under
`catalog/`. The site is documentation only; no package artifact, token or
secret enters it. Update `sprints.json` when a sprint item changes state; the
status page is generated from it.

## Playground and prop controls

Every component page carries a "Play with the props" panel, and
`playground.html` offers every component behind one picker. The controls are
derived from each entry's own Zod schema at build time (`controlsOf` in
`lib/catalog.mjs`): an enum becomes a select over its members, a boolean a
checkbox, a number or string an input, structured data a JSON editor. A change
re-mounts the real element through the catalog entry's `render()` with the new
props, `state` applied last, and rewrites the HTML snippet so the copy and the
render cannot disagree. "Copy link to this state" puts the props in the URL
hash (`#play=`), so a link reproduces what was on screen. Nothing here is a
copy of a component: the page bundle imports every component from
`packages/core/dist`. `site.test.mts` asserts every catalog entry is
present with its controls.

## Theming on the site and on the stage

Pages follow the OS theme by default and offer a persistent System / Light /
Dark / True dark switch in the masthead. `root.css` declares only
`color-scheme` for `[data-theme='system']` (its token values are the dark base
rule's), so `client/runtime.ts` resolves "system" to `light` or `dark` from
`prefers-color-scheme` and re-resolves on change; backlog U-162 moves that
into the package. The playground's stage deck themes the component itself:
`data-theme` on the stage (the cascade redeclares the token set on any
ancestor), brand strength and display mode on the surface shell, palette,
and the personalization axes (density, text scale, accent, motion) applied
through the library's own `toTokenOverrides()`, so a played accent gets the
AA-derived text and focus colours a real tenant would. "Compare themes"
mounts the same props under light, dark and true dark; "All six states"
mounts every designed state.

## Diagrams

A ```` ```mermaid ```` fence in any repository document becomes a
`<figure class="diagram">` on the site (`program/lib/markdown.mjs`), and the
generated pages draw their own: the landing page's "how it fits together"
flow, the program overview's sprint timeline and workflow, and the status
page's kanban board, all from `sprints.json`. GitHub renders the same fences
natively, so a diagram written once serves both.

Rendering is client-side with the Mermaid ESM build the program build copies
from `node_modules` into `assets/mermaid/` (only the chunks a page's diagram
types need are fetched). Pages without a diagram never load it. The loader in
`lib/layout.mts` themes every diagram from the resolved `--aui-*` tokens
and re-renders on `aui-theme-change`, so a diagram follows light, dark and
true dark like everything else. Off disk, or if the module fails to load, the
diagram source stays visible as text.

Use a diagram where a flow, a state machine, a sequence or a board says more
than prose; keep labels free of `;`, `#`, brackets and quotes, which Mermaid
reads as syntax (`#59;` is a literal semicolon). `test-results` smoke: render
every diagram page in Chromium in light and dark and assert each figure
reaches `data-diagram="rendered"` with no error SVG.

## Agent surfaces

The site is built to be read by coding agents as much as by people:

- **Markdown twin per page.** Every HTML page has a `.md` at the same path:
  repository documents are their source with links rewritten to sibling twins
  (`program/lib/markdown.mjs`), component pages are generated from the docs
  model (`lib/markdown-out.mts`), and the landing, program and status pages are
  generated from their data. Each page declares its twin with
  `<link rel="alternate" type="text/markdown">`; there is no visible
  affordance, the twins exist for `llms.txt` and the MCP server's docs
  resources.
- **`llms.txt` and `llms-full.txt`** at the site root (llmstxt.org shape): an
  index of every twin and machine surface, and the same set concatenated.
- **Machine surfaces** under `catalog/machine/`: `catalog.json`,
  `custom-elements.json`, the editor custom data, the package `llms.txt`, the
  agent skill, `AGENTS.fragment.md`, `recipes.json` when it exists, and an
  `index.json` with sizes and sha256 so a reader can verify what it fetched.
- `search-index.json`, `sitemap.xml` (HTML and Markdown URLs) and `robots.txt`
  pointing at `llms.txt`.

The site test asserts all of it: every page has a twin and declares it,
`llms.txt` lists every page and component, the hashes in the machine index
match the files, and the component Markdown carries properties, events and
selection metadata.

## Navigating the catalog

Eighty components need more than an alphabet. `lib/categories.mts` places
every entry in one of seven categories (agent surfaces, layout, navigation and
structure, data display, forms and input, status and feedback, overlays); the
grouping is exhaustive by construction, so a new component fails the docs
build until it is placed. From it the site derives:

- the sidebar: one collapsible group per category with a count, the current
  component's group open, the others collapsed; the filter box opens groups
  that have hits and restores them afterwards;
- the catalog index: a category strip that jumps to each section, and one
  section per category with a blurb and cards carrying the first sentence of
  each description;
- component pages: breadcrumbs (Catalog › category › component) and a pager
  to the previous and next component in the category;
- the command palette (`⌘K`, `Ctrl+K`, or `/` outside a field) on every page:
  components from the embedded index plus docs, program and reference pages
  from `search-index.json`, ranked by title match first, with keyboard
  navigation;
- `categories.json`, which the program build reads to group `llms.txt`.

## Status badge endpoints

GitHub's workflow badges need a session, so on a private repository they
render broken through the mobile app or an image proxy. The program build
writes `badges/<name>.json` in the shields.io endpoint schema
(`program/lib/badges.mts`) for consumers of
`https://img.shields.io/endpoint?url=<site>/badges/<name>.json`. Conclusions
are fetched from the Actions API only inside the Pages workflow (which has
`actions: read`); local builds and the tests write a deterministic `unknown`.
