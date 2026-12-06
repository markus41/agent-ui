# Troubleshooting

Symptom, most likely cause, where to look. Start with `diagnostics()` from
[Diagnostics](diagnostics.md): the last 32 wire entries tell you which side
went quiet.

## Nothing renders

| Symptom | Cause | Look at |
|---|---|---|
| Blank frame, `wireActivity` has `ui/initialize` and nothing after | The host never answered. The widget keeps serving notifications passively for 60 s and then stays on that path. | [Legacy hosts](legacy-hosts.md) |
| Blank frame, no wire activity at all | The document's script did not run: a CSP the host applied is stricter than the default, or the document was served without the bundle. | `pnpm smoke:widgets`; [Publishing](publishing.md#the-build) |
| Shell shows `loading` forever | No `ui/notifications/tool-result` arrived; the host called a tool without `_meta.ui.resourceUri`, or the tool is not visible to the app. | [Publishing](publishing.md#registering-with-a-server) |
| Shell shows `error` with a message | The tool result carried `isError`, or the payload failed the boundary parser. | [Surface shell](surface-shell.md) |

## Data does not bind

| Symptom | Cause | Look at |
|---|---|---|
| Component renders empty | `structuredContent` keys do not match declared public properties. Check `catalog.json` for the component's props. | [Data binding](data-binding.md) |
| A value is ignored | The key is a Lit internal, a DOM property, or a prototype member; binding refuses those by design. | [Data binding](data-binding.md) |
| Partial input never shows | `tool-input-partial` is coalesced on a 50 ms trailing window; the `state` flips to `streaming` on the first partial, content follows. | [Surface shell](surface-shell.md) |

## Looks wrong

| Symptom | Cause | Look at |
|---|---|---|
| Agent UI Kit colours under a themed host | `data-host="mcp-apps"` is missing on the shell, so the adapter does not match. A custom document must set it. | [Theming](theming.md) |
| One variable applies, another does not | The name is not in the standardized key set or failed the `--[a-z0-9-]` filter. | [Theming](theming.md#the-adapter) |
| Host fonts not used | `styles.css.fonts` is applied at document level only; a component stylesheet cannot carry `@font-face`. | [Theming](theming.md) |
| Content under a notch | Safe-area padding applies only in `fullscreen` and `pip`. | [Host context](host-context.md) |
| Frame never resizes | `reportSize` drops identical consecutive sizes; check `reports` and `lastHeight` in diagnostics. | [Diagnostics](diagnostics.md) |

## Errors from the bridge

| Error | Meaning |
|---|---|
| `CapabilityUnavailableError` | The host did not negotiate that capability, modality or display mode. Read `initializeResult.hostCapabilities` first. |
| `RequestTimeoutError` | The host did not answer within `requestTimeoutMs`. |
| `DisconnectedError` | The request outlived the connection, or `connect()` was superseded. |
| `ProtocolError` on a call | Your own argument failed validation: a credentialed URL, a bad content block, an out-of-range size. |
| `protocolError` event | The host sent something that failed to parse or exceeded a limit; the payload is on `raw`. |
| Host receives `-32601` for `tools/call` | The view did not declare `appCapabilities.tools`. |
| Host receives `-32002` | The host sent a request before initialize completed. |
| Host receives `-32000` / `-32001` | App-tool capacity exhausted / handler timed out; see `appToolDiagnostic`. |

## Build and release

| Symptom | Cause |
|---|---|
| `build:widgets` fails on `</script` | A component renders a literal `</script>` the bundle did not escape. |
| `build:widgets` fails on a non-ASCII character | A component or its copy carries a raw non-ASCII glyph; use an escape. |
| `build:widgets` fails on an `https://` reference | Something in the bundle would fetch at runtime; inline it. |
| `smoke:widgets` cannot launch a browser | Set `AUI_CHROMIUM_EXECUTABLE`, or install Playwright's Chromium. |
| `verify:packages` rejects a README | The package README lost a required string: the install line with the current version, the support and upgrade links. |

## Related

- [Diagnostics](diagnostics.md) — the buffer these rows read from.
- [Testing](testing.md) — the proof that should have caught it.
