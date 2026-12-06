# Rules for component authors

Read this before writing a component stylesheet. Every rule below is enforced
by a guard suite that runs in `pnpm gate`, so these are not conventions — a
violation fails the build. Each one exists because the alternative failed
silently somewhere the failure could not be seen.

## The rules

| Rule | Guard | What a violation looks like |
|---|---|---|
| Reference `--aui-*` tokens only. | `token-coverage.test.ts` | `--aui-glow is not in the contract` |
| Every `var()` carries a literal fallback. | `token-coverage.test.ts` | `--aui-text has no literal fallback` |
| All sites of a token use the *same* fallback. | `fallback-agreement.test.ts` | Two files disagreeing on one token's fallback |
| No raw colour outside a `var()` fallback. | `token-coverage.test.ts` | A bare hex, `rgb()`, `rgba()`, `hsl()`, `hsla()` or `oklch()` |
| No raw duration or easing inside a `transition` or `animation` declaration. | `motion-tokens.test.ts` | `raw duration "200ms"`, `raw easing "ease-in-out"` |
| A component with `@keyframes` also declares a reduced-motion block. | `motion-contract.test.ts` | Keyframes with no `prefers-reduced-motion` rule, in any prop variant |
| `root.css` declares every contract token, and nothing outside it. | `token-contract.test.ts` | `undeclared tokens: …` / `undeclared in contract.ts: …` |
| Base-rule values equal `TOKEN_DEFAULTS` exactly. | `token-contract.test.ts` | A value edited on one side only |
| No token or palette name mentions a hue. | `token-contract.test.ts`, `palette-contract.test.ts` | A token named for a colour rather than a role |
| An adapter maps inward with the contract's own fallback. | `adapters.test.ts` | See [Host adapters](adapters.md) |
| A component stylesheet declares no `@layer` of its own; the build wraps it. | `cascade-layers.test.ts` | `hand-written @layer in: …` |

## Tokens only, fallback always

The two halves are one rule. `var(--aui-text, #f7f9fc)` names a token that
exists and carries the contract value inline, so the component renders
correctly wherever the stylesheet did not load — an un-themed host, a widget
document, a test harness. A `var()` with no fallback is a component that can
render invisible, and it will do so only where nobody is watching.

The raw-colour scan strips `var()` expressions before matching, so a mandated
fallback is never reported as a violation, including nested fallbacks, an
`rgba()` fallback with its own parentheses, and a fallback inside `calc()`.
Comments are stripped first as well: a measured ratio quoted in the comment that
explains a fix is documentation, and flagging it would teach people to delete
the explanation rather than fix the code.

## One token, one fallback

Every `var(--aui-x, FALLBACK)` is a second definition of that token, and
there are well over a thousand of them in the component layer. Asserting that a
fallback *exists* does not stop them disagreeing — and the disagreement is
invisible until the one moment the fallback is load-bearing, which is precisely
the un-themed host it was written for.

`fallback-agreement.test.ts` therefore requires every site of a token to use
the identical fallback. It carries a small allowlist of known divergences, and
that list asserts in both directions: nothing outside it may diverge, and every
entry must *still* diverge, so a converged token forces its entry to be
deleted. Each entry must name the values, the authority and a resolution. One
entry stands today, for `--aui-fs-title`, whose contract value is fluid and
which therefore has no exact static stand-in.

The guard asserts agreement, not correctness: a token whose sites all say the
same wrong thing passes. The authority is always `TOKEN_DEFAULTS`.

## Motion

Duration and easing come from tokens because that is the only way a reduced-
motion preference can flatten them centrally. The scan isolates each
`transition` or `animation` declaration and looks inside only there, so a
`linear-gradient` elsewhere in the file is not mistaken for the `linear` timing
keyword, and prose mentioning a duration is left alone.

Keyframe animations are the exception the tokens cannot cover: an `animation`
shorthand carries its own duration, so zeroing `--aui-dur-*` does nothing to
it. A component that declares `@keyframes` must switch it off explicitly under
`prefers-reduced-motion: reduce`, and the guard checks every prop variant, not
just the sample payload.

## Fill roles and text roles

A colour that is right as a fill is not automatically readable as words. The
contract splits the one role where that matters: `--aui-color-warning` is the
fill, judged as a dot, badge or border against its own area, and
`--aui-color-warning-text` is the legible text weight. Paint words with the
text token. The same applies to the accent: `--aui-color-primary` is the
fill, `--aui-color-primary-text` the text weight, and the palette roles
follow the same split through `--aui-palette-solid` and
`--aui-palette-fg`.

## Deprecated aliases

`contract.ts` keeps five hue-named survivors — `--accent-cyan`,
`--accent-success`, `--accent-alert`, `--accent-amber`, `--accent-violet` —
mapped onto their role tokens in `root.css` so an old consumer stylesheet still
resolves. They are not contract tokens, so a component that reads one fails the
"not in the contract" check. Components never read them.

## Not a token: a breakpoint

A custom property is not substituted in a media feature, so a breakpoint
shipped as a token would do nothing while every call site looked right. Use the
`BREAKPOINTS` and `MEDIA_QUERIES` constants, or a container query; see
[Token reference](token-reference.md).

## Related

- [Token reference](token-reference.md) — the names and values to reference.
- [The cascade](cascade.md) — why the fallback is load-bearing.
- [Cascade layers](layers.md) — the layer a component's stylesheet ships in, and who applies it.
- [Host adapters](adapters.md) — the equivalent rules for an adapter stylesheet.
- [Contributing](../contributing/README.md) — running the gate locally.
