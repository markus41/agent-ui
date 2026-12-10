# The host element

`<aui-app-host>` is the other half of this package. Everything else here is
written from inside the iframe looking out; this is the surface that creates the
iframe.

It renders a `ui://` resource under the policy the resource's server declared,
denies every capability until the host grants it, hands a capability request out
as an event instead of deciding it, emits an audit record for every grant,
denial and use, and contains a crashed app rather than letting it take the
surface down.

## The split

The element lives in `@ahling_dev/agent-ui-core`; the protocol lives here.

`tools/guards/protocol-isolation.ts` confines wire vocabulary to the adapter
packages, and a component in the catalog is outside them. So `_meta.ui`, the
profile mime type and the `ui/…` method names are spoken in
`packages/mcp-apps/src/host.ts` and nowhere else, and the element is handed
finished strings plus a small neutral report envelope.

That is not guard-appeasement. It is what keeps a spec revision from becoming a
component migration (principle P1), and it is the seam a host-side
`McpAppBridge` plugs into later without the element changing at all.

```
resource + _meta.ui ──► createMcpAppHostPlan ──► { csp, allow, sandbox, document }
                              (this package)                │
                                                            ▼
                                                  <aui-app-host>
                                                            │
   app ──► ui/… wire message ──► toHostReport ──► McpAppHostReport
                              (this package)      ready | capability-request | error
```

## Framing an app

```ts
import { createMcpAppHostPlan } from '@ahling_dev/agent-ui-mcp-apps';
import '@ahling_dev/agent-ui-core/components/app-host';

const plan = createMcpAppHostPlan({ descriptor, content });

const host = document.createElement('aui-app-host');
host.resourceUri = plan.resourceUri;
host.appName = plan.name;
host.appSource = 'Finance workspace server';
host.appDocument = plan.document;
host.requestedCapabilities = ['read-workspace-state', 'propose-edits'];
host.allowedCapabilities = ['read-workspace-state'];
container.append(host);
```

`plan.document` already carries the policy: `createMcpAppHostPlan` runs the
resource's declaration through `validateResourceCsp` and `buildMcpAppCsp` and
inlines the result as a `<meta http-equiv>`. A host serving the app over HTTP
sets the same string as a response header instead; a host framing the resource
text — the ordinary MCP Apps delivery, since the resource arrives over the
protocol rather than from a URL — has no response to put a header on.

Nothing in the element assembles a policy fragment of its own. A host that
writes its own CSP has silently forked the one the server declared and the guard
suite checks.

## The three policy strings

| String | Built by | Default with nothing declared |
|---|---|---|
| CSP | `buildMcpAppCsp` | `default-src 'none'` … `connect-src 'none'` |
| iframe `allow` | `buildIframeAllow` | empty |
| iframe `sandbox` | `buildSandboxTokens` | `allow-scripts` |

The sandbox token set is the one policy string no builder derives from a
declaration — it is a constant, deliberately. `allow-same-origin` is absent and
must stay absent: combined with `allow-scripts` it hands the framed document its
own real origin back, and the isolation is gone. An app that needs more than
scripts is an app the host should serve from a dedicated origin through the
[sandbox proxy](sandbox-proxy.md), not one this token set should grow for.

## Capabilities

Nine, each denied until a host names it in `allowedCapabilities`. There is no
wildcard: a wildcard is how a capability set stops being a decision.

| Id | This app can… |
|---|---|
| `read-workspace-state` | read the current workspace state |
| `read-selected-files` | read files you pick for it |
| `propose-edits` | propose edits for you to review |
| `commit-edits-on-grant` | write those edits once you grant it |
| `open-external-link` | ask to open a link outside this window |
| `start-download` | ask to start a download |
| `invoke-host-tool` | call host tools by name |
| `write-clipboard-on-grant` | put text on the clipboard once you grant it |
| `post-notification-on-grant` | raise a notification once you grant it |
| `read-host-resource` | read resources the host makes available |
| `send-host-message` | send a message to the host conversation |

The ids name a **reach**, never a verdict, and that is load-bearing rather than
stylistic. `tools/guards/consent-boundary.test.ts` matches consent vocabulary as
a substring over the enum values a catalog entry declares, so an id spelled
`write-after-confirmation` would make this element read, to that guard, as a
second consent gate. `packages/mcp-apps/src/host.test.ts` asserts the rule
against the guard's own list, so a future id fails next to the list it belongs
to.

## It does not own consent

A capability request **leaves**. The element emits
`aui-app-capability-requested` and stops; whether to grant is the host
application's decision, made on the host's own consent surface with the controls
in its light DOM, and it arrives back as a changed `allowedCapabilities`.

The reason is the one `tools/guards/consent-boundary.test.ts` states: a gate that
lives in a shadow root disappears with the custom element, so a blocked or
un-upgraded element takes the gate with it rather than merely its styling. An
app host is the surface where that matters most. Use `aui-action-card` for the
control a person acts on.

What the element does render is the **fact**: a persistent access summary naming
every capability the app declared and whether it is in use or blocked, marked in
words as well as colour, and — when the app cannot proceed without one — the
`error` state naming what it was refused.

The summary's wording can come from the app. `capabilityLabels` (attribute
`capability-labels`, a JSON object) maps a capability
id to plain text such as `"Read your Outlook and Teams messages"`. It changes the
words and nothing else: every declared capability still renders its row and its
in-use or blocked mark, so an app cannot under-report its reach. Unknown ids and
non-string or blank values are dropped, invisible direction controls
(U+200E-200F, U+202A-202E, U+2066-2069) are stripped, labels are whitespace-collapsed, trimmed
and bounded to `MCP_APP_CAPABILITY_LABEL_LIMIT` characters, and always render as
text. A missing label falls back to the localized `appHost.capability.<id>`
message, then to `MCP_APP_CAPABILITY_SUMMARIES`.

A refused capability is **not** a sixth state (ruled 2026-09-02). The five
designed states in `packages/core/src/states.ts` are the five.

## Reports

The app speaks a three-message envelope on the `aui-app-host` channel:
`ready`, `capability-request`, `error`. Three is what a host surface can act on
without understanding the app; anything richer is the bridge's job.

`parseHostReport` is total — anything malformed, including input that throws
while being read, returns `null` — and the element authenticates every message
by exact `MessageEvent.source` identity against the frame it created. Origin is
not an identity here: the frame runs in an opaque origin, so its `event.origin`
is the string `"null"` and matches every other sandboxed frame on the page.

`toHostReport` maps real MCP Apps traffic onto the same envelope. It is the seam
a full host-side bridge replaces.

## Rendering modes

`sandboxed-iframe` runs the app. `structured` renders the identity, the access
summary and a host-projected `summary` slot, and runs nothing.

`McpAppRenderMode` also names `remote-dom` and `safe-html`. They are typed
extension points with no implementation behind them, and the element's schema
does not accept them — a host asking for one gets a refusal it can render rather
than a half implementation.

## Events

| Event | Meaning |
|---|---|
| `aui-app-capability-requested` | the app asked for access it has not been given |
| `aui-app-audit-recorded` | one audit line: `granted`, `blocked` or `used` |
| `aui-app-load-failed` | the app failed to load or stopped responding; already contained |
| `aui-app-reload-requested` | a person asked for it to be run again |
| `aui-app-open-externally-requested` | a person asked for it elsewhere |

Reload and open-elsewhere are **requests**. The element never reloads and never
navigates: a host that has just contained a misbehaving app is the only party
that should decide whether to run it again.

Audit records carry flat scalar fields. The host decides where to persist them and for how long.

## What stays the host's

Trusted-publisher identity, signed-resource verification, network egress policy
beyond the declared CSP, and the audit sink. This library ships the shape — a
typed capability set, an audit record, a policy partition — and refuses to ship
the decision.

## Proof

- `packages/mcp-apps/src/host.test.ts` — the plan, the parsers, the taxonomy.
- `packages/core/src/components/app-host/app-host.test.ts` — what the element
  decides, under happy-dom.
- `tools/visual/app-host.spec.ts` with `fixtures/mcp-apps/app-host/` — the three
  claims no unit test can make, because happy-dom has no browsing context: that
  a framed app really is isolated, that the declared policy really blocks
  egress, and that an app which throws really is contained. Run by
  `pnpm smoke:widgets`.

## Related

- [Sandbox proxy](sandbox-proxy.md) — the host-side isolation the spec requires
  for a dedicated origin.
- [Publishing](publishing.md#host-enforcement) — building the policy from
  declared domains.
- [Security](security.md) — the layers, from the view's side.
