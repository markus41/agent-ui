# Sandbox proxy

A web host must not load a `ui://` document directly. The spec puts an
intermediate iframe, the sandbox proxy, on another origin between the host
page and the view, so the view can never be same-origin with the host.
`@ahling_dev/agent-ui-mcp-apps` provides `McpAppHostPeer` for the host page
and `SandboxRelay` for the proxy page. Your application creates both iframes.

## The handshake

| Step | Direction | Message |
|---|---|---|
| 1 | Host | Creates the proxy iframe on the sandbox origin. |
| 2 | Proxy → Host | `ui/notifications/sandbox-proxy-ready` |
| 3 | Host → Proxy | `ui/notifications/sandbox-resource-ready` with `html`, optional `csp`, `permissions`, `sandbox` |
| 4 | Proxy | Creates the inner iframe with the CSP and permissions applied, writes the HTML into it. |
| 5 | Both | Every other JSON-RPC message is relayed unchanged in both directions. |

Both `sandbox-*` notifications terminate at the proxy and are never forwarded
to the view.

## Host side

Use `getToolUiResourceUri(tool)` to resolve the tool's UI resource. Read the
resource through your MCP client and use `createMcpAppHostPlan` to build the
document and its CSP and iframe policy.

Start listening before you navigate the proxy iframe. Check the
proxy-ready event's source and origin before creating the peer. Attach the
peer before sending the resource so it can receive the view's
`ui/initialize` request.

```ts
import { McpAppHostPeer } from '@ahling_dev/agent-ui-mcp-apps';
import { createSandboxResourceReadyNotification, parseSandboxProxyReady } from '@ahling_dev/agent-ui-mcp-apps/sandbox';

const permissions = (descriptor._meta?.ui ?? content._meta?.ui)?.permissions;

function waitForProxy() {
	return new Promise<Window>((resolve) => {
		function onProxyReady(event: MessageEvent) {
			const target = proxy.contentWindow;
			if (!target || event.source !== target || event.origin !== proxyOrigin) return;
			if (!parseSandboxProxyReady(event.data)) return;
			window.removeEventListener('message', onProxyReady);
			resolve(target);
		}
		window.addEventListener('message', onProxyReady);
	});
}

async function startPeer() {
	const ready = waitForProxy();
	proxy.src = new URL('/sandbox.html', proxyOrigin).href;
	const target = await ready;
	const peer = new McpAppHostPeer({
		target,
		source: window,
		targetOrigin: proxyOrigin,
		resourceUri: plan.resourceUri,
		hostInfo: { name: 'Review host', version: '1' },
		hostContext: {
			theme: 'light',
			locale: navigator.language,
			displayMode: 'inline',
			availableDisplayModes: ['inline', 'fullscreen'],
		},
		grantedCapabilities: ['invoke-host-tool'],
		handlers: {
			callTool: ({ name, arguments: args }, { signal }) =>
				callAuthorizedTool(name, args, signal),
			requestDisplayMode: ({ mode }) => applyDisplayMode(mode),
			sizeChanged: ({ height }) => {
				if (height !== undefined) fitInlineFrame(height);
			},
		},
	});

	try {
		target.postMessage(createSandboxResourceReadyNotification({
			html: plan.document,
			...(permissions === undefined ? {} : { permissions }),
			sandbox: plan.sandbox,
		}), proxyOrigin);
		await peer.waitUntilInitialized();
		peer.sendToolInput({ arguments: toolArguments });
		peer.sendToolResult(toolResult);
		return peer;
	} catch (error) {
		peer.destroy();
		throw error;
	}
}

const peer = await startPeer();
```

Use one peer per view resource. Call `updateHostContext(patch)` after
initialization to send theme, layout, or locale updates. Send the final
tool input once before the tool result. If tool execution is cancelled, call
`sendToolCancelled(reason)`.

The peer advertises and handles a privileged action when you supply both
the grant and the handler. Pass grants as `McpAppHostPeerCapability` values.

| Method | Grant | Handler |
|---|---|---|
| `tools/call` | `invoke-host-tool` | `callTool` |
| `resources/read` | `read-host-resource` | `readResource` |
| `ui/open-link` | `open-external-link` | `openLink` |
| `ui/message` | `send-host-message` | `message.handle` |

Check each tool name, URI, and link destination against your application's
policy inside its handler. `onAudit` receives records of capability use
and denials. Set `message.modalities` to accept content types beyond text.
The display-mode handler returns the mode the host actually applied. It
only receives requests for modes that the host and view support. A view
without a display-mode list defaults to inline.

Grants apply to one peer lifetime. When the host revokes a grant, call
`destroy()` to stop dispatch and abort in-flight handlers. Create a fresh
peer and view with the updated grants.

Call `await peer.teardownResource({ reason })` before removing the frames.
The peer sends teardown during negotiation or after initialization. It aborts
active handler signals, then detaches after the view replies
or the request times out. For immediate cleanup, use `destroy()`. For an
Effect scope, use `mountMcpAppHostPeer` from `./effect-host`.

`plan.document` carries the CSP. The notification carries the resource's
permissions and the sandbox attribute so the proxy can apply them to the iframe.
`createSandboxResourceReadyNotification` applies the same validation as
`createUiResource`: a bounded HTML5 document, the CSP validator, the
permissions validator, and a recognized-token check on an overriding
`sandbox` attribute (standard `iframe[sandbox]` tokens only, no duplicates,
at most 512 characters).

## Proxy side

```ts
import { parseSandboxResourceReady, SandboxRelay } from '@ahling_dev/agent-ui-mcp-apps/sandbox';

const resource = parseSandboxResourceReady(event.data);
if (resource) {
  const inner = mountInnerIframe(resource.html, resource.csp, resource.permissions, resource.sandbox);
  new SandboxRelay({
    host: { target: window.parent, source: window, expectedSource: window.parent, allowedOrigins: [hostOrigin] },
    view: { target: inner.contentWindow, source: window, expectedSource: inner.contentWindow },
    onProtocolError: ({ error }) => console.warn(error.message),
  });
}
```

`parseSandboxResourceReady` re-validates every field and returns `null` for
anything malformed, like every other parser in the package.

## The relay

`SandboxRelay` wires two message sources to two `postMessage` targets and
owns no DOM. Each side has its own `target`, `source`, `expectedSource`
(defaults to `target`), `allowedOrigins` and `targetOrigin` (`'*'` or a bare
origin; a path, query or fragment is rejected). Inbound events are
authenticated by exact `MessageEvent.source` identity, the same scheme the
bridge uses.

`viewInitialized` turns true once the view's `ui/notifications/initialized`
has passed through. A host request or notification that arrives before that
is still forwarded, because forwarding is the relay's own spec obligation
and withholding would swallow `ui/resource-teardown`, which the host sends
unconditionally and waits on. The host's ordering violation is reported
through `onProtocolError` with the raw payload instead.

`destroy()` detaches both listeners and is safe to call more than once.

## What the host still owns

- Serving the proxy document from an origin that is not the host's.
- Applying `buildMcpAppCsp` and `buildIframeAllow` output to the inner iframe.
- Calling `teardownResource()` and handling teardown failure before removing the frames.

## Related

- [Lifecycle](lifecycle.md) — where the handshake sits in the whole sequence.
- [Publishing](publishing.md#host-enforcement) — building the CSP and `allow` values.
- [Security](security.md#transport-authentication) — source identity and origin checks.
