# Legacy hosts: before the handshake

Some hosts still speak the pre-conformance shape: they never answer
`ui/initialize`, or answer it with something that is not a spec initialize
result, and they push notifications regardless. `McpAppBridge` on its own
would reject `connect()` after the timeout and detach, leaving the frame dead.

## What `HostBridge` does instead

It keeps exactly one `message` listener for the whole connection and feeds
every event to `McpAppBridge` first. While `McpAppBridge` is not connected it
also runs the raw payload through `parseHostMessage` — the same boundary
parser — and delivers notifications passively. Size reports go straight to
the wire on that path. Teardown is answered by whichever side is attached.

No reconnect is attempted: a host that ignored one `ui/initialize` gains
nothing from a second. A conformant host never sends a notification before it
has received `initialized`, so the passive path is by construction silent for
it, and nothing is ever delivered twice.

## The timeout

The widget's initialize timeout is 60 s, generous on purpose: the passive path
serves the widget meanwhile, so the only cost of waiting is a late
`initialized` for a slow but conformant host.

## What no longer works

The pre-conformance wire shapes `params.hostContext`, `params.result` and
`params.input` are no longer read. The desktop-host fixture at
`fixtures/mcp-apps/installer-host-context.json` shows the current handshake.
The widget treats notifications with those legacy shapes as empty.

## Related

- [Lifecycle](lifecycle.md) — the conformant sequence.
- [Diagnostics](diagnostics.md) — `protocolError` fires for every pre-handshake notification; expected noise here.
