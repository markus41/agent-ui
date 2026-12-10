# Lifecycle: the wire, in order

What a conformant host sees from a built widget, and what the widget does at
each step. Method names are the spec's.

```mermaid
sequenceDiagram
    participant S as MCP server
    participant H as Host
    participant V as View (widget)
    H->>S: resources/read ui://aui/stat-tile
    S-->>H: text/html#59;profile=mcp-app
    H->>V: load in sandboxed iframe
    V->>H: ui/initialize
    H-->>V: {protocolVersion, hostInfo, hostCapabilities, hostContext}
    V->>H: ui/notifications/initialized
    V->>H: ui/notifications/size-changed
    H->>V: ui/notifications/tool-input-partial (0..n)
    H->>V: ui/notifications/tool-input
    H->>V: ui/notifications/tool-result
    H->>V: ui/notifications/host-context-changed (any time)
    H->>V: ui/resource-teardown
    V-->>H: {}
```

## Step by step

| Step | Wire | The widget |
|---|---|---|
| Load | The document's inline module calls `startWidget()`. | Sets deterministic locale defaults (`lang="en-US"`, `dir="ltr"`, `data-aui-time-zone="UTC"`) so the first paint is never undefined, then connects. |
| Handshake | `ui/initialize` with `appInfo: { name: '@ahling_dev/agent-ui-core', version }`, `appCapabilities: { availableDisplayModes: ['inline', 'fullscreen', 'pip'] }`, `protocolVersion: '2026-01-26'`. | Correlated by id, bounded by a 60 s timeout. The result must carry the exact protocol version, a `hostInfo` name and version, and a `hostCapabilities` object; anything else rejects. |
| Initialized | `ui/notifications/initialized`, only after a valid result. | Applies the whole `hostContext` ([Host context](host-context.md)) and re-issues the last size measured before the handshake, because a conformant host honours only reports made after it. |
| Size | `ui/notifications/size-changed { width, height }` from a `ResizeObserver` on the root. | Deduped; an unchanged size is never re-sent, since hosts resize the frame on every notification. |
| Streaming input | `ui/notifications/tool-input-partial { arguments }`, zero or more. | `state="streaming"` on the first fragment; fragments coalesced through a 50 ms window and dispatched as `aui-tool-input` with `partial: true`. |
| Complete input | `ui/notifications/tool-input { arguments }`, at most once. | Clears any pending fragment, `state="loading"`, dispatches `aui-tool-input` immediately. |
| Result | `ui/notifications/tool-result`, params a standard `CallToolResult`. | Binds `structuredContent` ([Data binding](data-binding.md)); `state` becomes `ready`, `empty` (nothing in either half), or `error` (`isError: true`); dispatches `aui-tool-result`. |
| Cancellation | `ui/notifications/tool-cancelled { reason? }`. | `state="empty"` with the reason (at most 512 characters) as `state-detail`. |
| Context patch | `ui/notifications/host-context-changed`, a partial `HostContext`. | Top-level merge — a sent field replaces, an omitted field persists — then re-applied in full. |
| Display mode | `ui/request-display-mode { mode }` → `{ mode }`. | Through `HostBridge.requestDisplayMode()`; refused locally unless the mode is in both the widget's and the host's declared lists. |
| Link | `ui/open-link { url }`. | Through `HostBridge.openLink()`; credential-free `http(s)` only. |
| Log | `notifications/message`. | Through `HostBridge.log()`; a no-op unless the host negotiated `logging`. |
| Teardown | `ui/resource-teardown { reason }`, a request. | Answered `{}` in any state — even before the handshake — because the host waits on the reply before removing the frame. Everything is then disposed. |
| Health | `ping` from the host. | Answered `{}`. |
| App tools | `tools/list`, `tools/call` from the host. | The widget declares no `tools` capability, so both answer `-32601`. A custom view can register tools: [App tools](app-tools.md). |

Every inbound message is authenticated and cloned before any of this runs:
[Security](security.md).

## What "connected" means

`McpAppBridge.state` moves `idle → connecting → connected`. Every outbound
request except the handshake requires `connected`; the widget's `HostBridge`
serves a host that never completes the handshake passively instead
([Legacy hosts](legacy-hosts.md)). `ui/resource-teardown` moves the state to
`tearing-down` and back to `idle` once answered; `destroy()` ends it.

## Related

- [Host context](host-context.md) — the initialize result's largest part.
- [Surface shell](surface-shell.md) — the states each step sets.
- [Bridge reference](bridge-reference.md) — the same methods from a custom view.
