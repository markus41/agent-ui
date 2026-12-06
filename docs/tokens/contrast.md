# Contrast

Read this if you are deriving a colour rather than choosing one — a tenant
accent, a host-supplied brand colour, a computed foreground — or if you want to
know what "the tokens are accessible" actually guarantees. The package exports
the WCAG (Web Content Accessibility Guidelines) 2.1 luminance and ratio maths
plus the derivations built on it, in
[`contrast.ts`](../../packages/tokens/src/contrast.ts).

## The guarantee

A person or a tenant chooses a colour; they never choose a colour *pair*. Every
foreground that colour implies is derived, and each derivation is checked
against the surfaces the themes actually paint. That is why no personalization
axis can produce an unreadable surface, and it is the whole reason
[`toTokenOverrides`](personalization.md) accepts an accent but emits four
tokens.

The guarantee has a boundary worth stating plainly: these functions prove the
pair they derive. They say nothing about a colour used as text on some third
colour that no caller passed in. That gap is what a separate guard closes by
measuring the shipped theme blocks; see [Themes and palettes](themes.md).

## Exports

| Function | Returns |
|---|---|
| `relativeLuminance(hex)` | WCAG 2.1 relative luminance. Throws on anything that is not a 3- or 6-digit hex colour. |
| `contrastRatio(a, b)` | The ratio between two opaque colours. |
| `meetsAA(a, b)` | Whether that ratio is at least 4.5, the AA threshold for body text. |
| `deriveOnColor(background)` | Black or white, whichever contrasts better with the background. |
| `deriveAccentTextColor(accent, backgrounds)` | The accent stepped until it clears AA on every supplied background. |
| `deriveAccentTextColorForBrandSurfaces(accent, surfaces, accentWeight)` | The same, but each surface contributes both itself and its brand-forward mix. |
| `mixHex(foreground, background, weight)` | An sRGB mix using the same channel interpolation as CSS `color-mix(in srgb, …)`. |
| `contrastRatioAgainstMix(foreground, accent, surface, accentWeight)` | The exact rendered ratio against a brand-forward mixed ground. |

`mixHex` and `contrastRatioAgainstMix` reject a weight outside 0 to 1.

## How accent-as-text is derived

`deriveOnColor` solves the inverse problem: black or white text on an accent
fill. The harder case is an accent painted *as* text on an ordinary surface,
where a light accent on a light ground needs the accent itself stepped darker.

The search is deliberately finite. If the accent already clears AA on every
supplied background it is returned unchanged, after validating all of them, so
a malformed surface cannot hide behind an already-readable accent. Otherwise
the function picks the endpoint — black or white — with the better worst-case
ratio across those backgrounds, then walks the 255 representable steps from the
accent toward it and returns the first colour that clears AA everywhere. Moving
one 8-bit step at a time keeps the accent's hue as far as the sRGB grid allows,
and searching a finite set avoids a float search that stops on a colour which
rounds back below the threshold. If nothing qualifies, it throws rather than
publishing an unreadable colour — that only happens when a caller passes
mutually incompatible light and dark grounds as one group, which needs two
tokens, not one.

## Brand-forward grounds

A surface shell rendered at `brand-forward` tints its background with the
accent at 12%, so the accent can end up as text on a ground made partly of
itself. `deriveAccentTextColorForBrandSurfaces` therefore validates each
surface twice: the plain ground and its mixed one. The mixed channels stay
fractional on purpose — serialising the ground to an 8-bit hex colour first can
turn a 4.48 browser result into a 4.50 rounded-model result and select text
that misses AA in the shell people actually see.

Personalization passes the enumerated grounds `root.css` paints: the light
theme's base and raised surfaces for the light half, and the union of the base
rule, `dark` and `truedark` grounds for the dark half. A union, because one
accent token has to survive every dark ground a host may hand the same subtree.

## What the guards check

- Every accent in a spread that includes hostile mid-greys yields an
  `--aui-color-on-primary` that clears AA against it.
- The shipped defaults are themselves readable, primary against on-primary and
  text against the base surface.
- Every status role clears AA on the ground a badge actually composites — the
  strong translucent wash over the raised surface, not the raised surface alone.
- A locked axis emits no token at all.
- Every text-capable token in every shipped theme clears AA on both of that
  theme's opaque surfaces.

## Related

- [Personalization](personalization.md) — where these derivations are applied.
- [Themes and palettes](themes.md) — the per-theme contrast guard.
- [Rules for component authors](rules.md) — why a fill role must not be painted as text.
