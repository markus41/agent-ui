import { defineRecipe } from '../define.js';

/**
 * Launch checklist — The remaining steps before a workspace is ready to use.
 */
export const recipe = defineRecipe({
  name: "checklist",
  title: "Launch checklist",
  summary: "The remaining steps before a workspace is ready to use.",
  group: "application",
  category: "onboarding",
  uses: [
    "aui-card",
    "aui-checkbox",
    "aui-stack"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-card id="root">
  <aui-stack id="body">
    <aui-checkbox id="invite"></aui-checkbox>
    <aui-checkbox id="connect"></aui-checkbox>
    <aui-checkbox id="billing"></aui-checkbox>
  </aui-stack>
</aui-card>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "heading": "Launch checklist"
      },
      "body": {
        "state": "ready",
        "direction": "column",
        "gap": "2"
      },
      "invite": {
        "label": "Invite your team",
        "checked": true,
        "state": "ready"
      },
      "connect": {
        "label": "Connect a data source",
        "checked": true,
        "state": "ready"
      },
      "billing": {
        "label": "Add a billing method",
        "checked": false,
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
    "Use for a short, host-tracked list of setup steps a person works through at their own pace."
  ],
});
