# Inline launcher to fullscreen

A common MCP Apps shape: the tool result renders a compact card in the chat,
and the full app opens in a fullscreen panel beside or over the conversation.
The card shows a summary and one primary action; the full app has the real
header, tables, detail dialogs and "Open in …" links. This page builds that
pattern from the [bridge](bridge-reference.md) and [host context](host-context.md)
with no extra API.

## One document, two layouts

Ship one `ui://` resource. It reads `hostContext.displayMode` and renders the
launcher while `inline` and the full app while `fullscreen` (or `pip`). Don't
ship a second resource for the full app: the host keeps one frame, one
connection and one tool result, and only the layout changes.

```ts
import { McpAppBridge, type HostContext } from '@ahling_dev/agent-ui-mcp-apps';

const bridge = new McpAppBridge({
  target: window.parent,
  source: window,
  appInfo: { name: 'crm-view', version: '1.0.0' },
  // Offer fullscreen; the host decides whether it has it.
  appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
});

function render(context: HostContext | undefined) {
  const mode = context?.displayMode ?? 'inline';
  document.body.dataset['layout'] = mode === 'inline' ? 'launcher' : 'app';
  const canExpand = context?.availableDisplayModes?.includes('fullscreen') === true;
  expandButton.hidden = mode !== 'inline' || !canExpand;
}

bridge.on('hostContextChanged', render);
await bridge.connect();
render(bridge.hostContext);
```

## The launcher

Keep the inline card small and readable without expanding: a title, two or
three key facts from `structuredContent`, and one button. Report its real size
with `bridge.reportSize(width, height)` so the host doesn't reserve a tall
empty frame. Hide the expand button when the host's `availableDisplayModes`
doesn't include `fullscreen`. Some hosts only render inline, and the launcher
must still be useful there.

```ts
expandButton.addEventListener('click', async () => {
  const actual = await bridge.requestDisplayMode('fullscreen');
  // The host may refuse and return 'inline'; render() already ran with the
  // merged context, so there is nothing else to do here.
  if (actual === 'inline') expandButton.hidden = true;
});
```

`requestDisplayMode` throws `CapabilityUnavailableError` for a mode either side didn't declare, and otherwise resolves to the mode the host actually chose. Always
render from the merged context, never from the mode you asked for.

## The full app

In `fullscreen` the shell pads itself by `safeAreaInsets` (see
[host context](host-context.md)). Lay out the header, table and dialogs inside
that padded area. Offer a way back with `bridge.requestDisplayMode('inline')`.
The host can also leave fullscreen on its own, and that arrives as a
`hostContextChanged` with `displayMode: 'inline'`.

"Open in …" links go through `bridge.openLink(url)`, which requires the host's
`openLinks` capability and accepts only credential-free `http(s)` URLs. Hide
the link when `bridge.initializeResult?.hostCapabilities.openLinks` is absent
rather than letting the call throw `CapabilityUnavailableError`.

Detail dialogs stay inside the frame. Don't ask the host for a second frame
or a popup.

## Hosts

A web host offers this pattern by listing `fullscreen` in
`availableDisplayModes`, answering `ui/request-display-mode`, and resizing the
frame's container. That can be a side panel or an overlay. Send the new
`displayMode` and the panel's `safeAreaInsets` in the host-context change.
See the [sandbox proxy](sandbox-proxy.md) for the frame itself.

## Related

- [Surface shell](surface-shell.md): the `display-mode` attribute this drives.
- [Lifecycle](lifecycle.md): where display-mode requests sit on the wire.
- [Conformance](conformance.md): how unknown modes are handled.
