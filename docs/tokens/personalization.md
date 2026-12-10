# Personalization

Read this if a person or a tenant should be able to change how a surface looks
— its accent, spacing, text size, motion or font — without being handed raw
CSS. Personalization here is a fixed set of declared axes: a person picks a
value on an axis, and the library derives every dependent token, which is why
no preference can produce an unreadable or structurally broken surface.

## The axes

`STYLE_AXES` declares eight, and `UserPreferences` types them:

| Axis | Type | Effect |
|---|---|---|
| `theme` | `'light' \| 'dark' \| 'truedark' \| 'system'` | No token override. The host writes the value into `data-theme`; see [Themes and palettes](themes.md). |
| `accent` | hex colour string | Re-points four colour tokens, all derived (below). |
| `density` | `'compact' \| 'comfortable' \| 'spacious'` | Sets `--aui-density` to `0.85`, `1` or `1.2`. |
| `textScale` | number | Sets `--aui-text-scale`, clamped to 0.85–1.6. |
| `motion` | `'full' \| 'reduced' \| 'none'` | Shortens or zeroes the duration tokens (below). |
| `fontFamily` | `'system' \| 'humanist' \| 'geometric' \| 'serif' \| 'mono'` | Sets `--aui-font-sans` and `--aui-font-display` together, to a named stack (below). |
| `radius` | `'none' \| 'small' \| 'default' \| 'large' \| 'pill'` | Scales `--aui-radius-sm`/`-md`/`-lg` together (below). |
| `colorblind` | boolean | Declared as an axis; `toTokenOverrides` emits no token for it. |

## Tenant policy

`resolvePreferences(user, policy)` returns the preferences with every axis in
`policy.locked` removed. It binds an agent exactly as it binds a person: a
locked axis cannot be set by either, because the value is dropped before any
token is derived.

```ts
import { resolvePreferences, toTokenOverrides } from '@ahling_dev/agent-ui-tokens';

const prefs = resolvePreferences(
  { accent: '#3dd6d0', density: 'compact', textScale: 1.25, motion: 'reduced' },
  { locked: ['accent'] },
);

for (const [token, value] of Object.entries(toTokenOverrides(prefs))) {
  surface.style.setProperty(token, value);
}
```

With `accent` locked, that call emits no accent tokens at all — not a rejected
value, and not a silent fallback to the caller's colour.

## What `toTokenOverrides` derives

It returns a partial map from token name to value. Only the axes present
produce entries.

| Preference | Tokens written |
|---|---|
| `accent` | `--aui-color-primary` (the accent itself), `--aui-color-on-primary`, `--aui-color-primary-text`, `--aui-focus-ring` |
| `density` | `--aui-density` |
| `textScale` | `--aui-text-scale` |
| `motion: 'none'` | `--aui-dur-instant`, `-fast`, `-base`, `-slow`, all `0ms` |
| `motion: 'reduced'` | `--aui-dur-base` `80ms`, `--aui-dur-slow` `120ms`; instant and fast are left alone |
| `fontFamily` | `--aui-font-sans`, `--aui-font-display` (always the same value) |
| `radius` (not `'default'`) | `--aui-radius-sm`, `--aui-radius-md`, `--aui-radius-lg` |

The accent case is the one that carries real work. The caller supplies one
colour; the library derives the rest. `--aui-color-on-primary` is whichever
of black or white contrasts better with the accent used as a background.
`--aui-color-primary-text` is a `light-dark()` pair, because a single colour
cannot meet AA against a light and a dark surface at once: each half is the
accent stepped toward the endpoint with the best worst-case contrast across
every ground that side actually paints, including the brand-forward shell
ground mixed at 12% accent. The focus ring is set to the same derived pair —
a raw tenant accent can be nearly invisible against a surface tinted with that
same accent. The derivation itself is documented in [Contrast](contrast.md).

A malformed accent throws rather than emitting a broken token.

## Font family

`fontFamily` is a named system stack, not free text — there is no string to
sanitize, only a closed set of literal stacks the library ships:

| Value | Stack |
|---|---|
| `system` | `"Public Sans", "Segoe UI", ui-sans-serif, system-ui, -apple-system, sans-serif` (byte-identical to root.css's own `--aui-font-sans`/`-display` default) |
| `humanist` | `"Seravek", "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", "Source Sans Pro", sans-serif` |
| `geometric` | `"Century Gothic", "Avenir Next", Poppins, "URW Gothic", Futura, sans-serif` |
| `serif` | `"Iowan Old Style", "Palatino Linotype", "URW Palladio L", Georgia, serif` |
| `mono` | `"Cascadia Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, monospace` (byte-identical to `--aui-font-mono`) |

Every stack ends in a generic family and none fetches a remote font, so an
unmapped host still degrades to a real, locally-installed face — and the
widget's font-src-less CSP is untouched by any choice on this axis. An
unrecognized value throws rather than emitting a broken token, the same as a
malformed `accent`.

`fontFamily` sets `--aui-font-sans` and `--aui-font-display` to the same
value, keeping the pair byte-identical as `--aui-font-display`'s own default
comment in `contract.ts`/`root.css` requires.

## Radius

`radius` scales the three `--aui-radius-*` rungs together:

| Value | sm | md | lg |
|---|---|---|---|
| `none` | `0px` | `0px` | `0px` |
| `small` | `2px` | `4px` | `8px` |
| `default` | *(omitted — root.css's own `4px`/`8px`/`14px` apply)* | | |
| `large` | `8px` | `14px` | `22px` |
| `pill` | `999px` | `999px` | `999px` |

`pill` pushes every rung past any component's own dimension, the standard way
to force a fully rounded corner regardless of the element's size. `default`
is not omitted because it fails validation — it is the one value whose whole
job is to produce no override, so an explicit `radius: 'default'` and no
`radius` preference at all are indistinguishable in the returned token map.
An unrecognized value throws rather than emitting a broken token.

## Why the multipliers work

`--aui-density` and `--aui-text-scale` change nothing on their own. They
work because every `--aui-space-*` and `--aui-fs-*` token is a `calc()`
expression over them, so re-pointing one multiplier moves the whole scale at
once. Two consequences follow:

- A host adapter that maps a space or type token must keep the multiplier in
  the mapped value, or the axis silently stops applying under that host. A
  guard checks for it; see [Host adapters](adapters.md).
- An override applied to a nested element only affects that subtree if the
  derived tokens are re-declared there. That is what the `[data-brand-strength]`
  rule does; see [The cascade](cascade.md).

## What a consumer may set

Public `--aui-*` properties, on the surface boundary element. Nothing else in
a component is contract. In declarative mode the personalization resolver is
host-owned — an A2UI payload cannot set personalization fields, and the
resolver's result is schema-validated and applied after authored props. Each
catalog component declares its own personalization schema, or opts out with an
explicit `null`, and every declared prop carries a description; a guard
enforces both.

## Related

- [Contrast](contrast.md) — the derivations behind the accent tokens.
- [The cascade](cascade.md) — where an override belongs.
- [Host adapters](adapters.md) — keeping the axes alive under a host.
- [A2UI](../a2ui/README.md) — the host-owned personalization resolver.
