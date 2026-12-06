import { defineRecipe } from '../define.js';

/**
 * Code and preview — A full-width diff followed by the explanation of what changed.
 */
export const recipe = defineRecipe({
  name: "code-and-preview",
  title: "Code and preview",
  summary: "A full-width diff followed by the streaming explanation of what changed.",
  group: "agent",
  category: "ai-prompt",
  uses: [
    "aui-diff",
    "aui-flex",
    "aui-streaming-text"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-flex id="root">
  <aui-diff id="diff"></aui-diff>
  <aui-streaming-text id="explanation"></aui-streaming-text>
</aui-flex>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "4",
        "align": "stretch"
      },
      "diff": {
        "beforeText": "export function total(items) {\n  return items.length;\n}",
        "afterText": "export function total(items) {\n  return items.reduce((sum, i) => sum + i.qty, 0);\n}",
        "beforeLabel": "Before",
        "afterLabel": "After",
        "state": "ready"
      },
      "explanation": {
        "label": "What changed",
        "text": "Counted quantity instead of item count, so the total now reflects real stock.",
        "state": "streaming"
      },
      },
    },
  ],
  states: [
    "ready",
    "streaming"
  ],
  whenToUse: [
    "Use when an agent proposes a code change and narrates it at the same time. Keep the explanation below the comparison so narrow embedded surfaces preserve readable code; the diff arranges its own before and after panes when space allows."
  ],
});
