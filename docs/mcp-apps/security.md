# Security model

The document runs on an origin it does not control, under a policy it does
not choose, next to a host it must not trust blindly. Each layer assumes the
layer above may be hostile or merely wrong.

## Transport authentication

`McpAppBridge` accepts an inbound `MessageEvent` only when `event.source` is
identical (`===`) to the configured `expectedSource` — the widget passes
`window.parent` — and only when `allowedOrigins`, a list or a predicate,
admits `event.origin` when supplied. A predicate that throws is a refusal.

Outbound `postMessage` targets `'*'`, because the sandbox proxy's origin is not
knowable by the view in advance. Nothing the view sends is sensitive enough for
that to matter: the handshake, a size, a mode, a URL.

## Wire hygiene

Every inbound payload goes through `cloneJsonValue` before a single field is
read. It rejects prototype-pollution keys (`__proto__`, `constructor`,
`prototype`), accessors, symbols, non-plain objects, sparse or non-index array
properties, non-finite numbers, and anything over the protocol limits:

| Limit | Default |
|---|---|
| Depth | 32 |
| Entries per payload | 20 000 |
| Array length | 10 000 |
| String length | 2 000 000 |
| Key length | 1 024 |

Proxy traps and throwing getters are contained: the parser throws only its own
`ProtocolError`, and the JSON-RPC layer turns that into a `protocolError`
event rather than a crash. `parseHostMessage` in core has the same guarantee
and returns `null` for any input, including one that throws while being read.

## Outbound validation

Every outbound request clones its params through the same limits. Content
blocks are checked per type: `text` needs a string; `image` and `audio` need
base64 data and a media type; `resource_link` needs a name and an absolute URI;
`resource` needs exactly one of `text` or `blob`. `openLink` accepts only
credential-free `http(s)`. Message text is bounded to 100 000 characters,
resource URIs to 2 048.

## Capability gating

Every outbound operation checks the capability negotiated at initialize and
throws `CapabilityUnavailableError` rather than posting a request the host
never offered. Modalities are checked per block: a host that negotiated
`message: { text: {} }` cannot be sent an image. The table is in the
[Bridge reference](bridge-reference.md#methods).

## Style variables

Only custom-property names (`--[a-z0-9-]{1,128}`) reach `setProperty`. Without
that filter a host could send `{ display: 'none' }` or `{ position: 'fixed' }`
and hide or reposition the surface.

## Data binding

`structuredContent` keys are assigned only when they match a declared public
Lit property of the slotted component. `innerHTML`, `onclick` and prototype
members are never reachable from a payload. See [Data binding](data-binding.md).

## The document's own policy

The built document adds a second, script-only Content Security Policy that
authorizes its inline module by SHA-256 hash. Policies intersect, so the
host's `'unsafe-inline'` compatibility allowance cannot authorize another
inline script injected into the document. Every `</script` inside the bundle
is escaped so a string literal a component renders cannot close the script
element early.

## Server side

`createUiResource` and its validators refuse what the spec would let a careless
server ship: a non-`ui://` URI, or one with credentials, a query or a fragment;
a document that is not HTML5; a CSP origin with a path; a wildcard that is not
a subdomain of a concrete domain; an unknown permission; a `domain` that is a
URL rather than a hostname.

## Related

- [Sandbox proxy](sandbox-proxy.md) — the host-side isolation the spec requires.
- [Publishing](publishing.md#host-enforcement) — building the host policy from declared domains.
