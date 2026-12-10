# Architecture

Five pieces ship embedded mode, and two boundaries keep protocol knowledge
from leaking into the eighty components that must never need it.

## The pieces

| Piece | Where | Owns |
|---|---|---|
| Protocol runtime | `packages/mcp-apps` (`@ahling_dev/agent-ui-mcp-apps`) | JSON-RPC over `postMessage`: `McpAppBridge`, the strict parsers, the app-tool server, the `ui://` helpers, the sandbox-proxy helpers. No UI, no DOM at module scope, no MCP SDK. |
| The protocol-aware component | `packages/core/src/components/surface-shell/` | `aui-surface-shell`, the boundary parser, the transport, the document bootstrap, data binding, the document template. |
| Host theming adapter | `packages/tokens/src/adapters/mcp-apps.css` | Standardized host style variables → `--aui-*` tokens. |
| The build | `scripts/build-widgets.mts` | One document per component, plus the manifest. |
| The proofs | `tools/guards/widget-csp.test.ts`, `tools/visual/widget-smoke.spec.ts`, `scripts/build-widgets.test.mts` | The document under the real policy, in a real browser, with the right manifest. |

## Inside the document

```
widget-entry.ts      document: locale, observers, fonts, dimensions, diagnostics, events
    │
host-bridge.ts       transport: one message listener, McpAppBridge underneath, passive fallback
    │
host-protocol.ts     shapes: the only file that reads params.*
    │
surface-shell.ts     rendering: attributes in, five designed states out
    │
<aui-<component>>  the catalog component, unaware any of this exists
```

Each layer talks only to the one below it, and only in the framework's own
types.

## The two boundaries

**P1 — one protocol-aware component.** Only `surface-shell/` may speak the
wire. `tools/guards/protocol-isolation.test.ts` fails the gate if protocol
vocabulary (`ui/initialize`, `_meta.ui`, `text/html;profile=mcp-app`, and the
deprecated forms too) appears anywhere else in `packages/core`. A spec
revision therefore stays a change to one folder.

**P2 — no SDK type crosses the boundary.** `host-protocol.ts` parses every
wire shape into `HostContext` and `HostMessage`, the framework's own types,
and returns `null` rather than throwing for any input. `host-bridge.ts` is the
only file in `packages/core` that imports the protocol package, and it exposes
none of that package's types beyond `LogLevel`, `AppToolDiagnostic`, and
`JsonValue` on the options it takes.

## Outside the document

```
MCP server ──resources/read──▶ Host ──sandbox-resource-ready──▶ Sandbox proxy ──▶ <iframe csp>
    ▲                            │                                                  │
    └── tools/call (proxied) ────┴──────── JSON-RPC over postMessage ───────────────┘
```

The host proxies the MCP server: a `tools/call` the view sends goes to the
host, which forwards it to the server under its own policy. The view never
holds a server connection.

## Related

- [Lifecycle](lifecycle.md) — the messages, in order.
- [Security](security.md) — what each layer refuses.
- [Publishing](publishing.md) — how the document is assembled.
