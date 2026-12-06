import { defineRecipe } from '../define.js';

/**
 * API keys — A copyable key, and the empty state before any key exists.
 */
export const recipe = defineRecipe({
  name: "api-keys",
  title: "API keys",
  summary: "A copyable key, and the empty state before any key exists.",
  group: "application",
  category: "settings",
  uses: [
    "aui-card",
    "aui-clipboard",
    "aui-empty-state",
    "aui-stack"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-card id="root">
  <aui-stack id="body">
    <aui-clipboard id="key"></aui-clipboard>
    <aui-empty-state id="empty"></aui-empty-state>
  </aui-stack>
</aui-card>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "heading": "API keys"
      },
      "body": {
        "state": "ready",
        "direction": "column",
        "gap": "4"
      },
      "key": {
        "label": "Production key",
        "value": "sk_live_...redacted",
        "state": "ready"
      },
      "empty": {
        "title": "No additional keys yet",
        "actionLabel": "Create a key",
        "state": "ready"
      },
      },
    },
  ],
  states: [
    "ready",
    "empty"
  ],
  whenToUse: [
    "Use for the page listing API keys, including before any key beyond the default has been made."
  ],
});
