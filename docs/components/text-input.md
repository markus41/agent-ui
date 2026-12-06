# TextInput: live search and deliberate edits

Use `InputChanged` for live search. Use `CommitRequested` and `CancelRequested`
for inline rename or another edit that the host must accept or reject. Keep
the accepted value in host state; the component's `value` remains the live
draft for compatibility with existing search and native form behavior.

| Browser event | Detail | Boundary |
|---|---|---|
| `aui-input-changed` | `{ value }` | Each native input, including composition updates. Existing behavior is unchanged. |
| `aui-input-commit-requested` | `{ value, reason: "change" \| "enter" }` | Native change, normally after mouse/keyboard blur, or Enter outside composition. |
| `aui-input-cancel-requested` | `{ value, reason: "escape" }` | Escape outside composition. |

Requests never save, accept or revert a host value. Set `value` to
the accepted or corrected text after validating a commit request, or restore
the host's accepted text after a cancel request. Setting a value emits no edit
event. Synchronous rejection works even when the accepted value is unchanged.
On remount, supply that accepted value explicitly.

Enter and Escape suppress their browser default actions: they do not submit
the enclosing form or clear a search field. A trailing blur does not duplicate
a handled commit/cancel request. The next native input opens a new edit;
pressing Enter again may explicitly retry a rejected edit. Repeated keys,
composition keys (`isComposing`, composition lifecycle and key code 229), and
disabled/read-only/transient controls do not produce completion requests.

## Agent and declarative use

The catalog carries both request schemas and their browser identities. The
existing A2UI renderer forwards all three details through the host's declared,
allowlisted action. Route `context.event.reason` inside that handler: absent
means live input; `change` or `enter` means commit requested; `escape` means
cancel requested. Do not attach an unconditional save action to the control,
because that same action also receives live input. No protocol or A2UI
eligibility changes are introduced.

```json
{
  "id": "rename",
  "component": "TextInput",
  "value": "My trail",
  "label": "Trail name",
  "inputId": "trail-name",
  "describedBy": "rename-help rename-error",
  "autocomplete": "off",
  "spellcheck": false,
  "state": "ready",
  "action": { "event": { "name": "edit-trail-name" } }
}
```

This is a v0.9 component entry. The host supplies its surface, action handler,
description nodes and validation policy; a payload does not create a backend.

## Native input metadata

| Property / generated parameter | Actual inner-input behavior |
|---|---|
| `inputId` / `InputId` | Sets the native input's `id`. The custom element's `id` stays independent. |
| `describedBy` / `DescribedBy` | Links description IDs from the custom element's host tree through `ariaDescribedByElements`. |
| `autocomplete` / `Autocomplete` | Forwards the native token string, such as `off`, `name`, or `section-profile given-name`. |
| `spellcheck` / `Spellcheck` | Sets the native boolean property. Defaults to true; HTML `spellcheck="false"` is also honored. |

IDs use 1–128 ASCII letters/digits/underscore/dot/colon/hyphen, starting with a
letter, digit or underscore. Descriptions accept at most 16 IDs separated by
single spaces. Autocomplete accepts up to 256 letters, digits, spaces and
hyphens; the browser interprets the token grammar. Empty/omitted identity,
description and autocomplete values clear the respective override. Invalid
controlled strings are omitted; invalid declarative data fails validation.

ARIA IDREF attributes alone cannot cross shadow roots. Description references
therefore point from the inner input outward to nodes in the host's document
or shadow tree. Chromium exposes those actual relationships to assistive
technology, even though setting element reflection clears the string
`aria-describedby` attribute. Notices inserted or replaced later are linked,
text updates stay live, and remount resolves references again. Removing
`describedBy` clears the relationship and stops observing host nodes.

Description nodes must share the custom element's tree. IDs inside a Field or
another component's private shadow root are not reachable. This relationship
requires browser ARIA element-reflection support; retain native controls in a
host that lacks it. The required `label` remains the accessible name.

## Effect host

Use the [controlled TypeScript binding](../effect/README.md) to set typed properties and subscribe to the browser events listed above.
