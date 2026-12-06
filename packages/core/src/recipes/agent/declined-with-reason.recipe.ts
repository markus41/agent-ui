import { defineRecipe } from '../define.js';

/**
 * Declined with reason — An action a person turned down, with the reason it was declined.
 */
export const recipe = defineRecipe({
  name: "declined-with-reason",
  title: "Declined with reason",
  summary: "An action a person turned down, with the reason it was declined.",
  group: "agent",
  category: "approvals",
  uses: [
    "aui-action-card",
    "aui-banner",
    "aui-stack"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-action-card id="action"></aui-action-card>
  <aui-banner id="reason"></aui-banner>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "3"
      },
      "action": {
        "phase": "declined",
        "summary": "Deploy release 2.4.0 to production.",
        "tone": "neutral",
        "state": "ready"
      },
      "reason": {
        "message": "Declined: budget for this quarter is already exhausted.",
        "tone": "warning",
        "state": "ready"
      },
      },
    },
  ],
  states: [
    "ready",
    "loading"
  ],
  whenToUse: [
    "Use to show why a proposed action was turned down, after the decision has already been made."
  ],
  alternatives: [
    "approval-checkpoint"
  ],
});
