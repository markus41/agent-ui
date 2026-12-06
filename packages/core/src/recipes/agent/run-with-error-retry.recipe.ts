import { defineRecipe } from '../define.js';

/**
 * Run with error and retry — A failed tool call with a retry control beside it.
 */
export const recipe = defineRecipe({
  name: "run-with-error-retry",
  title: "Run with error and retry",
  summary: "A failed tool call with a retry control beside it.",
  group: "agent",
  category: "tool-runs",
  uses: [
    "aui-button",
    "aui-stack",
    "aui-tool-call-card"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-tool-call-card id="call"></aui-tool-call-card>
  <aui-button id="retry"></aui-button>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "3"
      },
      "call": {
        "toolName": "run_migration",
        "phase": "failed",
        "summary": "Apply migration 0042_add_index.",
        "errorText": "Lock timeout after 30s.",
        "state": "error"
      },
      "retry": {
        "label": "Retry",
        "variant": "solid",
        "state": "ready"
      },
      },
    },
  ],
  states: [
    "ready",
    "error"
  ],
  whenToUse: [
    "Use when a tool call failed and the next step is a person deciding whether to retry it."
  ],
});
