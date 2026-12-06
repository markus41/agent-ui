# Documentation

Use the shared Lit components, theme tokens, and protocol runtimes to build and host agent interfaces.

## Start here

### Build with the Kit

- [Use components](components/using-components.md) in your own app. See the [token cascade](tokens/cascade.md) and [component states](components/states.md).
- [Try working examples](components/working-examples.md), including the [review queue in A2UI and Effect](effect/review-queue-hosts.md).
- [Give a coding agent the Kit](agents/README.md) through the [catalog server](mcp-apps/catalog-server.md) or the [component catalog](components/catalog.md).
- [Theme a surface](tokens/themes.md) with [host adapters](tokens/adapters.md).

### Connect an agent or host

- [Render an A2UI surface](a2ui/quick-start.md). Review [validation and security](a2ui/security.md) and [personalization](components/personalization.md).
- [Show a streaming AG-UI run](ag-ui/quick-start.md) with a [run state store](ag-ui/state-store.md), or [replay a Vercel AI SDK stream](effect/vercel-ui-message.md).
- [Serve an MCP App](mcp-apps/quick-start.md), then [publish the widget](mcp-apps/publishing.md). To build the host, start with [the sandbox proxy](mcp-apps/sandbox-proxy.md) and [host theming](mcp-apps/theming.md).
- [Build a scoped Effect host](effect/README.md) for a controlled or [A2UI surface](a2ui/effect.md).

### Contribute to the Kit

- [Set up a checkout](contributing/setup.md) and run [the gates](contributing/gates.md).
- [Author a component](components/authoring.md) using the [token rules](tokens/rules.md) and [component guards](components/guards.md).

## Contracts

- [Support and compatibility](../SUPPORT.md)
- [Upgrading coordinated packages](../UPGRADING.md)
- [Host-owned consent](components/consent-boundary.md)
