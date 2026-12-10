# Localization

For anyone rendering components for a person who is not in en-US/UTC, and for
anyone authoring a component that formats a number, a date or a sentence.
Localization is additive: no component gained a required attribute for it, and
a page that provides nothing still renders deterministically. This page answers
"how do I set locale, time zone and direction, and how do I replace the built-in
copy?"

The module is [`../../packages/core/src/localization.ts`](../../packages/core/src/localization.ts),
re-exported from the package root and also available on its own subpath as
`@ahling_dev/agent-ui-core/localization`.

## Providing a context

```ts
import { setLocaleContext } from '@ahling_dev/agent-ui-core/localization';

setLocaleContext(document, {
  locale: 'ar-EG',
  timeZone: 'Africa/Cairo',
  messages: ({ id, defaultMessage, values }) => translate(id, defaultMessage, values),
});
```

A context can be provided on a `Document`, a `ShadowRoot`, or any `Element`, so
one subtree can differ from the rest of the page. `getLocaleContext(node)`
resolves the nearest provider by walking up through shadow boundaries;
`clearLocaleContext(root)` removes one; `subscribeLocaleContext(node, listener)`
re-renders a component when the context it resolves to changes.
`createLocaleContext(input)` builds one without installing it.

| Field | Default | Notes |
|---|---|---|
| `locale` | `en-US` | Canonicalized through `Intl.getCanonicalLocales`. |
| `timeZone` | `UTC` | Canonicalized through `Intl.DateTimeFormat`. |
| `direction` | derived | Never set directly; see below. |
| `messages` | `defaultMessageProvider` | Interpolates `{name}` placeholders into the default message. |

The fallback is always `en-US` and `UTC` — never the machine's ambient
settings. A surface that renders the same way on every machine is the point;
an ambient default makes a bug reproduce only on the reporter's laptop. An
invalid or unbounded value (over 128 characters, or one `Intl` rejects) is
discarded in favour of the default rather than thrown.

## Direction

`direction` is derived from the locale, not configured: `Intl.Locale.textInfo`
first, falling back to the maximized script against a list of right-to-left
scripts. Components additionally set `dir="auto"` on host-authored text — a
label, a value, a unit, a caption — so each string establishes its own bidi
direction regardless of the surrounding page.

For keyboard behaviour, `horizontalArrowStep` in
[`../../packages/core/src/keyboard-navigation.ts`](../../packages/core/src/keyboard-navigation.ts)
maps an arrow key to a DOM-order step in the element's own text direction, so
Left/Right stay visually correct in a right-to-left surface.

## Formatting and copy

```ts
formatMessage(context, 'statTile.delta.down', 'down {magnitude}', { magnitude: '4.3%' });
formatNumber(1284000, context);
formatDate('2026-03-14', context, { year: 'numeric', month: 'short', day: 'numeric' });
```

`formatMessage` asks the context's `messages` provider for the string, keyed by
a stable id, and falls back to interpolating the default message if the provider
returns a non-string or throws — a broken translation bundle degrades to English
rather than to a blank surface. Message ids are namespaced per component, for
example `dataGrid.state.empty.title` and `toolCallCard.duration.milliseconds`.

`formatNumber` returns an empty string for a non-finite value. `formatDate`
accepts a `Date`, a string or a number; a calendar-only `YYYY-MM-DD` string is
formatted in UTC so the authored day survives every offset, while a date-time
value uses the context's time zone.

## Inside a component

A Lit component either subscribes directly:

```ts
override connectedCallback(): void {
  super.connectedCallback();
  this.stopLocaleSubscription = subscribeLocaleContext(this, () => this.requestUpdate());
}
```

…or adds `LocaleController`
([`../../packages/core/src/locale-controller.ts`](../../packages/core/src/locale-controller.ts)),
which does the same through Lit's reactive-controller lifecycle and exposes the
resolved context as `.context`.

In embedded mode the widget applies deterministic `lang`, `dir` and
`data-aui-time-zone` defaults before the host answers, then the host's own
`locale` and `timeZone` — see [`../mcp-apps/host-context.md`](../mcp-apps/host-context.md).

## Related

- [Designed states](states.md) — the state copy `formatMessage` localizes.
- [Accessibility](accessibility.md) — direction, focus order and announcements.
- [Using components](using-components.md) — the `./localization` subpath.
- [`packages/core/src/localization.ts`](../../packages/core/src/localization.ts)
