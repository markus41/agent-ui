# Destination icons in NavItem

`NavItem` keeps a destination's text label as its accessible name. A controlled
TypeScript host can add a recognizable SVG through `iconSvg`.
The existing `icon` string remains the fallback. The count is an
accessible description; the icon and chevron are decorative.

## Controlled web

```ts
import '@ahling_dev/agent-ui-tokens/root.css';
import '@ahling_dev/agent-ui-core/components/nav-item';
import type { NavItem } from '@ahling_dev/agent-ui-core/components/nav-item';

const destination = document.querySelector<NavItem>('aui-nav-item')!;
destination.label = 'Projects';
destination.icon = 'P';
destination.iconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18v14H3z"/></svg>';
destination.state = 'ready';
destination.addEventListener('aui-nav-item-activated', () => openProjects());
```

Assign the property in application code; there is no `icon-svg` attribute or
rich-markup slot. `openProjects` is the host's own navigation handler. Safe
`href` values retain link semantics, but every click and middle-click is still
prevented and reported to the host. Keyboard behavior remains native.

## Effect host

Use the [controlled TypeScript binding](../effect/README.md) to set typed properties and subscribe to the browser events listed above.

## Accepted geometry and fallback

The component parses a detached XML document, checks the complete input, then
copies only allowed SVG nodes into its shadow tree. It never connects parsed
markup. The supported subset is intentionally smaller than general SVG:

- One `svg` root with a positive `viewBox`; optional SVG namespace declaration.
- `g`, `path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, and `polygon`.
- Numeric geometry; `none` or `currentColor` fill/stroke; stroke widths, caps,
  joins, fill rules and opacity. The component forces decorative semantics.
- At most 8192 characters, 64 elements including the root, and 16 attributes
  per element. Numeric attributes are finite and bounded to 4096 in magnitude;
  path and point strings are at most 4096 characters.

Scripts, links, images, external paint, nested SVG, interactive controls, text,
event handlers, styles, transforms, IDs/classes, scope attributes, comments and
doctype declarations reject the entire icon. Invalid or unsupported input
shows the glyph, or no icon when the glyph is empty. Extract static geometry
from a host icon definition; do not serialize a rendered `RenderFragment`.

The public `icon` part controls icon color and font size. SVG sizes follow the
same panel/rail token scale as glyphs and stay within their own viewport.
Forced colors use system ink. Rich content adds no focus target; active/current,
count, chevron, focus outline and designed states keep their existing behavior.

## Declarative and native boundaries

`iconSvg` is a controlled `elementProperties` entry, absent from the
model-facing `props` schema and never forwarded by the catalog renderer.
Declarative data continues to use the literal-text `icon` string. This change
does not add A2UI eligibility, a markup protocol, or arbitrary child content.

Component and browser proofs cover SVG projection and rejection, keyboard and
middle-click behavior, forced colors and a 68px rail. The controlled binding forwards properties, resets omitted properties and delivers activation events.
