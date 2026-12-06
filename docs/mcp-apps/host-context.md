# Host context: what the widget does with each field

The host describes its environment in `hostContext` at initialize and patches
it later with `ui/notifications/host-context-changed`. `host-protocol.ts`
parses it into the framework's own `HostContext`; the widget applies the full
merged context on every message, so a field a host has reported stays
reflected until the connection resets.

| Host sends | Parsed as | Applied |
|---|---|---|
| `theme` | `'light' \| 'dark'`, defaulting to `light` when never sent | `data-theme` on the shell — the token cascade keys off it. |
| `styles.variables` | Only keys matching `--[a-z0-9-]{1,128}` with string values | `style.setProperty` on the shell. Names a host stops sending are removed, because the wire replaces the whole map. Ordinary property names (`display`, `position`) never pass the parser, so a host cannot hide or reposition the surface this way. |
| `styles.css.fonts` | A string of at most 100 000 characters | One owned `<style data-aui-host-fonts>` in `<head>`, replaced in place, removed on an empty string. Document level, because `@font-face` does not cross a shadow boundary. |
| `displayMode` | `inline \| fullscreen \| pip` | The shell's `display-mode` attribute. |
| `availableDisplayModes` | Known modes only; an unknown mode is dropped, not the list | Consulted by `requestDisplayMode()`. |
| `containerDimensions` | Per axis: fixed (`height` / `width`) wins over flexible (`maxHeight` / `maxWidth`); non-finite or negative values dropped | On the root element, per the spec's View Behavior: fixed → `height: 100vh`, flexible → `max-height: <n>px`, unbounded → neither. Same for width. `maxHeight` is also kept on the context as the fixed height or the bound. |
| `safeAreaInsets` | All four non-negative numbers, or nothing | Inline padding on the shell while `displayMode` is `fullscreen` or `pip`; cleared otherwise. |
| `locale`, `timeZone` | Canonicalised through `localization.ts`; invalid values dropped | `lang`, `dir` (RTL scripts get `rtl`), `data-aui-time-zone` on `<html>`, plus the framework's locale context so formatting components agree with the host. |
| `platform` | `web \| desktop \| mobile` | Kept on the context; not reflected. |
| `deviceCapabilities.touch`, `.hover` | Booleans, only when present | `data-touch` / `data-hover` on the shell; removed when never reported. |
| `toolInfo.tool.name` | `[A-Za-z0-9_.-]{1,128}` | The shell's `tool-name`; the loading and streaming titles become "Waiting for `<name>`" / "Receiving `<name>`". |
| `userAgent` | Dropped by the core parser (kept by the protocol package) | — |

## Merging

A patch is a partial `HostContext`. The merge is top-level, as the spec's
`Partial<HostContext>` implies: a field the host sends replaces that field
entirely — `styles.variables` included — and a field it omits is unchanged.
This is what lets a host revoke a stale style variable by sending the map
without it.

## In a custom view

`McpAppBridge.hostContext` holds the merged protocol-level context (it keeps
`userAgent` and the raw `styles`), and `hostContextChanged` fires with the
full context after initialize, after every patch, and after
`requestDisplayMode` resolves. The appliers the widget uses are exported for
reuse: `applyContainerDimensions`, `applySafeAreaInsets`,
`applyDeviceCapabilities`, `applyHostFonts`, `applyWidgetLocale` from
`components/surface-shell/embedded/widget-entry`.

## Related

- [Theming](theming.md) — how `styles.variables` reach the tokens.
- [Surface shell](surface-shell.md) — the attributes this table sets.
- [Security](security.md) — why the variable-name filter exists.
