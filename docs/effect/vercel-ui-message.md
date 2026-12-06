# Replay a Vercel UI Message stream

The example reads the AI SDK UI Message Stream v1 format, then projects it
through the kit's transcript, reasoning panel and tool call card. It uses the
existing SSE reader and run store. The host provides the response and owns the
request, identity and any approval decisions.

From the repository root:

```sh
pnpm build:packages
node tools/vercel/replay.mts
```

Pass a path to an SSE recording to try another stream. The example prints
component props, approval requests and diagnostics as JSON. It applies text and
reasoning blocks in arrival order. Tool cards update once their input or output
is available. An approval request contains the original tool call and approval
IDs so a host can act on the right request.

The included recording is an offline example. A real application sends the
approval response to its own backend. The example reports unfamiliar parts and
does not handle provider-specific data, files, sources, step resets or approval
resumption. Render output as text, or use the host's sanitizer before passing
rich content to a slot.

[AI SDK stream protocol](https://ai-sdk.dev/docs/ai-sdk-ui/stream-protocol) ·
[Host-owned consent](../components/consent-boundary.md)
