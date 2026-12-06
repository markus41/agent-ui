# App tools

A view can be a tool server. It registers tools on the bridge; the host lists
and calls them over the same channel it uses for everything else, and the
handler runs inside the iframe with whatever the view knows: the selected
row, the current filter, the scroll position.

## Declaring the capability

App tools exist only when the view declared them at initialize:

```ts
new McpAppBridge({
  // ...
  appCapabilities: { availableDisplayModes: ['inline'], tools: {} },
});
```

Without `tools`, `tools/list` and `tools/call` are answered `-32601`.

## Registering a tool

```ts
const unregister = bridge.registerAppTool({
  name: 'select_row',
  description: 'Select one row in the grid the person is looking at.',
  inputSchema: {
    type: 'object',
    properties: { id: { type: 'string' }, mode: { type: 'string', enum: ['focus', 'open'] } },
    required: ['id'],
    additionalProperties: false,
  } as const,
  outputSchema: { type: 'object', properties: { selected: { type: 'boolean' } } },
  handler: async ({ id, mode }, { signal }) => {
    await grid.select(id, { signal });
    return { content: [{ type: 'text', text: `Selected ${id}` }], structuredContent: { selected: true } };
  },
});
```

| Rule | Detail |
|---|---|
| Name | `[A-Za-z0-9_.-]{1,128}`, unique per bridge. |
| Description | At most 4 096 characters. |
| Schemas | Both must be `type: 'object'` at the top and compile under the subset below; otherwise registration throws `ProtocolError`. |
| Typing | An `inputSchema` written `as const` types the handler argument through `InferJsonSchema`. Any other schema keeps a plain `JsonObject`. |
| Context | The second argument carries `signal`, which aborts on disconnect, destroy, teardown or timeout. |
| Registration changes | Notify the host with `notifications/tools/list_changed` while connected. |

## What happens on a call

| Step | On failure |
|---|---|
| Arguments are validated against `inputSchema`. | `-32602`, diagnostic `invalid-input` |
| A handler slot is taken, or the call queues. | `-32000` when the queue is full, diagnostic `capacity` |
| The handler runs under `appToolTimeoutMs`. | `-32001`, diagnostic `timeout`; the slot is released at once |
| `structuredContent` is validated against `outputSchema`. | `-32603`, diagnostic `invalid-output` |
| The result is posted. | A throwing handler answers `-32603` (`handler-error`), unless it threw an `RpcError`, which is forwarded as is |

Defaults are 4 concurrent handlers and 32 queued calls. Handler error text
never reaches the host; the `appToolDiagnostic` event carries the outcome,
the reason, and the live queue depth, so a view can meter itself without
logging a payload.

Disconnect, `destroy()` and teardown abort every active and queued call.
Generation fencing keeps a handler that settles after a reconnect from
posting a second response onto the new connection.

## The JSON-schema subset

`compileJsonSchema(schema, label)` accepts exactly these keywords and rejects
any other at compile time, so a keyword the validator would ignore can never
pass as enforcement.

| Keyword | Form |
|---|---|
| `type` | one of `null`, `boolean`, `object`, `array`, `number`, `integer`, `string`, or a non-empty array of them |
| `properties`, `required`, `additionalProperties` | objects; `additionalProperties` as a boolean or a schema |
| `items` | one schema for every element |
| `enum`, `const` | JSON values |
| `minimum`, `maximum`, `minLength`, `maxLength`, `minItems`, `maxItems` | inclusive bounds |
| `format` | `uri`, `date-time`, `email` |
| `oneOf`, `anyOf` | at most 16 subschemas each |
| `$ref` | `#/definitions/<name>` or `#/$defs/<name>`, resolved against the root, not combined with other validation keywords |
| `$schema`, `$id`, `title`, `description`, `default`, `examples`, `deprecated`, `readOnly`, `writeOnly` | retained annotations, not enforced |

One depth counter (32) covers structural nesting, `oneOf`/`anyOf` branches
and `$ref` chasing, so a cyclic schema is rejected rather than compiled to
arbitrary depth. A `$ref` used for de-duplication compiles.

## Related

- [Bridge reference](bridge-reference.md) — the registration methods and the diagnostic event.
- [Diagnostics](diagnostics.md) — the widget-level view of the same signals.
- [Security](security.md) — why input validation happens before a handler sees anything.
