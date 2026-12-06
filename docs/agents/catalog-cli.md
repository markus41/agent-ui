# Offline catalog CLI

The installed core package provides `agent-ui-kit`. It calls the same
`callTool` handlers and installed catalog artifacts as the MCP server, without
starting a server, accessing the network, downloading dependencies, or writing
project files. Existing MCP workflows remain available.

```sh
agent-ui-kit tools
agent-ui-kit search_components '{"intent":"review a change before approval","limit":3}'
agent-ui-kit get_component_schema '{"name":"ToolCallCard"}'
agent-ui-kit get_component_examples '{"name":"ToolCallCard"}'
agent-ui-kit get_recipe '{"name":"approval-request"}'
agent-ui-kit get_tokens '{"prefix":"--aui-color"}'
agent-ui-kit validate_props '{"name":"ToolCallCard","props":{}}'
agent-ui-kit --human list_recipes
```

Commands use the exact MCP tool names and arguments. `tools` returns their
shared input schemas. JSON output is the default (`--json` is optional).
`--human` prints indented JSON, or a concise tool listing. Put the format flag
before the command. Single-command output is the unchanged shared
`ToolOutcome`: `{ "ok": true, "payload": ... }` or
`{ "ok": false, "invalidParams": ..., "message": ... }`.

Use `-` instead of inline JSON to read stdin, including in PowerShell:

```powershell
Get-Content -Raw requests.json | agent-ui-kit batch -
```

The batch input is a non-empty array of `{ "name": "get_tokens",
"arguments": { "prefix": "--aui-color" } }` objects. Results form an array
in request order; tool-level failures do not stop subsequent requests. The
catalog loads once per process, and lazy schema imports share the existing MCP
cache across the batch. Batch envelope errors reject the whole batch before
any tool runs. No shell command strings are evaluated.

Exit codes are stable: `0` successful tool results; `1` lookup/tool failure or
validation payload with `valid: false`; `2` invalid invocation, JSON, request
shape, or tool parameters; `3` unexpected runtime/install failure. For a batch,
the highest result code wins. Invocation/runtime errors use
`{ "ok": false, "error": { "code": "invalid_input" | "runtime_failure",
"message": "..." } }`. Output is always on stdout; package diagnostics may
appear on stderr. Consumers should inspect each outcome, not just the exit.

Only explicitly listed read tools are exposed. `add_component` is unavailable,
including in batches; retain the existing MCP explicit-apply workflow for
scaffolding writes. Validation has the same installed-package requirements as
MCP (including the A2UI package for A2UI validation); no missing package is
automatically installed. A missing required catalog artifact fails with code 3.
