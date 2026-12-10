# Publishing widgets

A widget is one self-contained HTML document per catalog component, served
by an MCP server as a `ui://` resource and named from a tool's metadata.
This page is the path from a checkout to a host rendering the document.

## The build

```sh
pnpm build:widgets
```

builds the packages, then runs `scripts/build-widgets.mts`, which reads the
core catalog, bundles the widget entry with each component inlined, and
writes `artifacts/widgets/<component>.html` plus `surface.html`, the shell
with nothing slotted, for a host that drives the surface itself. Nothing is
committed; `artifacts/` is build output.

Every emitted document must pass these assertions or the build fails:

| Assertion | Why |
|---|---|
| Starts with `<!doctype html>` | Quirks mode breaks inherited table colours. |
| ASCII only | A host serving without a charset header would show mojibake. |
| Exactly one `</script` | Any other is a breakout the bundle should have escaped. |
| No fetchable `https://` reference | The default CSP is `default-src 'none'`; nothing loads at runtime. |
| Contains `ui/notifications/initialized` | Proof the host bridge is in the bundle. |

The document carries its own script-only CSP, authorizing the inline module
by SHA-256 hash, and sets `data-host="mcp-apps"` on the shell so the tokens
adapter applies. See [Theming](theming.md).

## The manifest

`artifacts/widgets/manifest.json`:

```json
{
  "schemaVersion": 1,
  "packageVersion": "0.6.0",
  "catalogId": "…",
  "widgets": [
    { "id": "metric-tile", "component": "aui-metric-tile", "file": "metric-tile.html",
      "resource": { "uri": "ui://aui/metric-tile", "name": "…", "mimeType": "text/html;profile=mcp-app" } }
  ]
}
```

Each `resource` is produced by `createUiResource`, so a name that cannot be
a legal `ui://` URI fails at build time rather than at a consumer's first
`resources/read`. A manifest with zero widgets is a build error.

## Registering with a server

```ts
import { createUiResource, withUiToolMetadata } from '@ahling_dev/agent-ui-mcp-apps/server';
import { readFile } from 'node:fs/promises';

const html = await readFile('artifacts/widgets/metric-tile.html', 'utf8');
const { resource, content } = createUiResource({
  uri: 'ui://aui/metric-tile',
  name: 'Metric tile',
  text: html,
});
// `resource` answers resources/list; `content` answers resources/read.

const tool = withUiToolMetadata(
  { name: 'open_incidents', inputSchema: { type: 'object' } },
  resource.uri,
  ['model', 'app'],
);
// Register `tool` with your server SDK; its `_meta.ui` now names the resource.
```

`createUiResource` validates the URI, the HTML5 document (exactly one of
`text` or `blob`), and the optional `csp`, `permissions`, `domain` and
`prefersBorder`, and writes them into `_meta.ui` on both objects.
`withUiToolMetadata(tool, resourceUri?, visibility?)` links a tool to the
resource and sets who may call it: `model`, `app`, or both. `createMcpAppsClientCapabilities`, `getMcpAppsCapability` and
`supportsMcpApps` handle the `io.modelcontextprotocol/ui` extension
capability on the client side.

## Host enforcement

The server declares; the host enforces. Two helpers build what a host needs
from what a resource declared:

| Helper | Output |
|---|---|
| `buildMcpAppCsp(csp?, options?)` | The iframe's Content Security Policy. With no declaration: `default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; font-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'`. Declared `resourceDomains` widen the script, style, image, media and font directives; `connectDomains` open `connect-src`; `frameDomains` open `frame-src`; `baseUriDomains` replace `base-uri`. A host can pass `{ allowDataFonts: true }` (also `createMcpAppHostPlan({ ..., csp: { allowDataFonts: true } })`) to add `data:` to `font-src` for views that inline their fonts; it is host-only and never read from the resource's declaration. |
| `buildIframeAllow(permissions?)` | The iframe `allow` attribute from `camera`, `microphone`, `geolocation`, `clipboardWrite`. |

`validateUiUri`, `validateResourceCsp` and `validatePermissions` are the
same checks `createUiResource` runs, exported for a host validating what a
server sent.

## Proving the build

```sh
pnpm smoke:widgets
```

loads a built document from `file://` under the default CSP and asserts it
runs with no console errors, that the manifest points at real files, and
that a tool result binds. See [Testing](testing.md).

## Related

- [Quick start](quick-start.md) — the same path in ten minutes.
- [Security](security.md#server-side) — what the validators refuse and why.
- [Sandbox proxy](sandbox-proxy.md) — the host-side requirement for web hosts.
