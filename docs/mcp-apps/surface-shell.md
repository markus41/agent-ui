# The surface shell in embedded mode

`aui-surface-shell` is the outermost container of any agent surface and the
only component that knows a host exists. It renders only from its attributes;
in embedded mode the widget drives it entirely, and it never sees a wire
message.

## States

| `state` | Shows | Set when |
|---|---|---|
| `loading` | "Loading this surface" (or "Waiting for `<tool>`") | Complete tool input arrived. |
| `streaming` | "Receiving content" (or "Receiving `<tool>`") | The first partial input arrived. |
| `empty` | "Nothing to show yet" | A result with nothing in it, or a cancellation. |
| `error` | "Could not render this surface" | A result with `isError: true`, or an unknown state value. |
| `offline` | "Disconnected from the host" | Available to a controlled consumer; the widget does not set it. |
| `ready` | The slotted content | A result with content. |

The designed copy sits in one persistent live region (`role="alert"` for
`error`, `role="status"` otherwise) that stays mounted across every change,
so screen readers announce transitions. An unrecognised `state` renders as
`error` on purpose: honest about something being wrong rather than showing
stale content.

## Attributes

| Attribute | Values | Set by |
|---|---|---|
| `state` | the six above | The widget, from tool traffic. |
| `state-detail` | text | The widget: a cancellation reason, or a failed result's first text block (each at most 512 characters). Replaces the built-in detail line. |
| `tool-name` | `[A-Za-z0-9_.-]{1,128}` | The widget, from `toolInfo.tool.name`. |
| `display-mode` | `inline`, `fullscreen`, `pip` | The widget, from host context. `fullscreen` drops the radius and fills the block axis; `pip` adds a hairline ring. |
| `brand-strength` | `inherit-host`, `blend`, `brand-forward` | Generated widgets set `inherit-host` so the host controls the frame. Standalone shells default to `blend`. |
| `data-theme` | `light`, `dark` | The widget, from host context. |
| `data-touch`, `data-hover` | `true`, `false` | The widget, from `deviceCapabilities`. |
| `data-host` | `mcp-apps` | The document, so the tokens adapter's rules match. |

## Events

Both bubble and are composed, so slotted content and document listeners see
them.

| Event | `detail` | When |
|---|---|---|
| `aui-tool-input` | `{ arguments, partial }` | Each complete input immediately; fragments about once per 50 ms. |
| `aui-tool-result` | `{ result }` — the parsed `CallToolResult`, or `undefined` for an empty result | After binding, on every result. |

Both are declared on the catalog entry, so the docs site,
`custom-elements.json`, and the generated TypeScript binding carry them.

## Controlled and declarative use

The same element works outside embedded mode with the same attributes; a
controlled page sets `state` and `state-detail` itself, and the A2UI catalog
entry exposes `state`, `displayMode`, `toolName`, and `stateDetail` as props.
Never nest one shell inside another.

## Related

- [Lifecycle](lifecycle.md) — which wire step sets which state.
- [Data binding](data-binding.md) — what happens before `aui-tool-result`.
