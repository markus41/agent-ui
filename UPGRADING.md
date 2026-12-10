# Migrating a host to Agent UI Kit

Coordinated version: 0.13.2. Install all five packages from npm at this version together. Use `@ahling_dev/agent-ui-ag-ui@0.13.2` for streaming and `@ahling_dev/agent-ui-mcp-apps@0.13.2` for embedded widgets.

Update component and event prefixes to `aui-`, CSS variables to `--aui-*`, and the catalog ID to `aui://agent-ui/v1`. The A2UI, AG-UI, and MCP wire identifiers retain their upstream spelling. Replace generated native wrappers with scoped mounts. See [Effect hosts](docs/effect/README.md) for entry points and teardown.
