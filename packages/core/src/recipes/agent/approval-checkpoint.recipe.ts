import { defineRecipe } from '../define.js';

/**
 * Approval checkpoint — One decision a person must make, with the tool call behind it.
 */
export const recipe = defineRecipe({
  name: "approval-checkpoint",
  title: "Approval checkpoint",
  summary: "One decision a person must make, with the tool call behind it.",
  group: "agent",
  category: "approvals",
  uses: [
    "aui-approval-card",
    "aui-stack",
    "aui-tool-call-card"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-approval-card id="approval"></aui-approval-card>
  <aui-tool-call-card id="call"></aui-tool-call-card>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "4"
      },
      "approval": {
        "title": "Ship the 2.4 release",
        "description": "Restarts checkout for every active session.",
        "risk": "moderate",
        "effects": [
          "Restarts checkout",
          "Cannot be undone once started"
        ],
        "decision": "pending",
        "state": "ready"
      },
      "call": {
        "toolName": "deploy_release",
        "phase": "awaiting-approval",
        "summary": "Deploy release 2.4.0 to production.",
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
    "Use for a single tool call a person must approve before it runs, in an embedded MCP Apps surface."
  ],
});
