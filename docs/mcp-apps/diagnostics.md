# Diagnostics

A widget has to be debuggable without ever leaking a host payload. Two
channels do that: a content-free ring buffer the page can read, and forwarding
to the host's log when the host asked for it.

## `diagnostics()`

`startWidget()` returns a disposer that is also an object:

```ts
const widget = startWidget();

widget.diagnostics();
// {
//   wireActivity: [{ kind: 'request', method: 'ui/initialize', at: 12.4 }, …], // last 32
//   reports: 3,
//   lastWidth: 640,
//   lastHeight: 412,
// }

widget(); // dispose
```

Each `wireActivity` entry records the kind (`notification`, `request`,
`response`, `error`), the protocol method name when there is one, and a
`performance.now()` timestamp. Arguments, results and host payloads never
enter it, by construction.

## Forwarding to the host

When the host negotiated the `logging` capability, the widget relays two
bridge events as `notifications/message` at level `warning`:

| Event | What is sent |
|---|---|
| `protocolError` | The error's `name` and `message`; never the raw payload. |
| `appToolDiagnostic` | The diagnostic as-is: tool name, outcome, reason, active and queued counts. |

Without that capability `HostBridge.log()` is a no-op, so a widget never posts
an unsolicited notification.

## From a custom view

`McpAppBridge.on('protocolError', …)` and `on('appToolDiagnostic', …)` expose
the same events; `bridge.log(level, data, logger?)` throws
`CapabilityUnavailableError` when `logging` was not negotiated, so check
`initializeResult.hostCapabilities.logging` first or wrap the call.

## Related

- [Troubleshooting](troubleshooting.md) — reading the buffer when something is stuck.
- [Bridge reference](bridge-reference.md#events) — every event the bridge emits.
