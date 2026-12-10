# Sandbox proxy

A web host must not load a `ui://` document directly. The spec puts an
intermediate iframe, the sandbox proxy, on another origin between the host
page and the view, so the view can never be same-origin with the host. The
`./sandbox` entry of `@ahling_dev/agent-ui-mcp-apps` covers the handshake and
the relay; the host still owns the iframes.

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

```ts
import { createSandboxResourceReadyNotification, parseSandboxProxyReady } from '@ahling_dev/agent-ui-mcp-apps/sandbox';

window.addEventListener('message', (event) => {
  if (event.source !== proxy.contentWindow) return;
  if (parseSandboxProxyReady(event.data)) {
    proxy.contentWindow.postMessage(
      createSandboxResourceReadyNotification({ html, csp, permissions }),
      proxyOrigin,
    );
  }
});
```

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
- Sending `ui/resource-teardown` and waiting for the reply before removing the frames.

## Related

- [Lifecycle](lifecycle.md) — where the handshake sits in the whole sequence.
- [Publishing](publishing.md#host-enforcement) — building the CSP and `allow` values.
- [Security](security.md#transport-authentication) — source identity and origin checks.
