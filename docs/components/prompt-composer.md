# Prompt composer host contract

`aui-prompt-composer` owns the multiline editor and send action for an agent
conversation. The host owns transport, the controlled draft, attachments and
the decision about what a submission does.

This shipped in the coordinated `0.8.0` release; published `0.7.0` contains
neither the inner selector properties nor the slots. A host on `0.7.0` keeps its
native composer until it upgrades and verifies the change in that host.

## Controlled web

```html
<aui-prompt-composer id="composer">
  <span slot="attachments">report.pdf <button type="button">Remove</button></span>
  <button slot="toolbar" type="button">Choose model</button>
  <svg slot="send-glyph" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M2 8 14 2l-4 12-2-5-6-1Z"></path>
  </svg>
</aui-prompt-composer>
```

```ts
import '@ahling_dev/agent-ui-core/components/prompt-composer';
import type { PromptComposer } from '@ahling_dev/agent-ui-core/components/prompt-composer';

const composer = document.querySelector<PromptComposer>('#composer')!;
composer.label = 'Message';
composer.value = draft;
composer.textareaTestId = 'chat-composer-input';
composer.sendTestId = 'chat-composer-send';
composer.addEventListener('aui-composer-input-changed', updateDraft);
composer.addEventListener('aui-composer-submitted', sendMessage);
```

`textareaTestId` and `sendTestId` are properties, not HTML attributes. They
forward one stable `data-testid` to the actual native textarea and button.
Accepted values contain 1–128 letters, digits, periods, underscores, colons or
hyphens. Other values are omitted. The properties are controlled-only catalog
properties and are absent from the model-facing props schema.

## Composition slots

- `attachments` is rendered between the editor and toolbar in a localized
  `group` named "Attachments". It wraps within narrow hosts and becomes inert
  when the composer is disabled. Attachment content and remove actions remain
  host-owned.
- `toolbar` holds related actions such as model and knowledge pickers. It keeps
  its existing `toolbar` role and "Message actions" name.
- `send-glyph` is decorative. The component hides it from assistive technology,
  makes it inert and leaves the visible send label in place as the button name.

Slots receive light-DOM nodes. The component never parses slot markup or turns
strings into HTML. Do not put an interactive control in `send-glyph`; it cannot
receive focus or events.

The public parts `attachments`, `send-glyph` and `send-label` let a host adapt
layout and presentation without entering the shadow root.

## Effect host

Use the [controlled TypeScript binding](../effect/README.md) to set typed properties and subscribe to the browser events listed above.

## Declarative mode

PromptComposer is explicitly A2UI eligible. Declarative payloads may fill the
`attachments`, `toolbar` and `send-glyph` named child slots. The runtime routes
those slot names separately from props, and the catalog renderer adds fixed
light-DOM slot wrappers. A model cannot set `textareaTestId` or `sendTestId`:
they are absent from the Zod props schema, so the A2UI runtime rejects them as
unknown props. A declarative send glyph receives an additional inert,
`aria-hidden` wrapper before projection.

Enter submits, Shift+Enter inserts a newline, IME composition is preserved,
and the public `focus()` contract still targets the native textarea. State
changes remounting the ready controls preserve the two selector properties and
slotted light-DOM content.
