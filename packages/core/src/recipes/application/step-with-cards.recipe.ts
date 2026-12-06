import { defineRecipe } from '../define.js';

/**
 * Step with cards — One onboarding step choosing between a small number of paths.
 */
export const recipe = defineRecipe({
  name: "step-with-cards",
  title: "Step with cards",
  summary: "One onboarding step choosing between a small number of paths.",
  group: "application",
  category: "onboarding",
  uses: [
    "aui-card",
    "aui-stack",
    "aui-stepper"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-stepper id="stepper"></aui-stepper>
  <aui-card id="solo"></aui-card>
  <aui-card id="team"></aui-card>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "4"
      },
      "stepper": {
        "steps": [
          {
            "id": "account",
            "label": "Account",
            "status": "done"
          },
          {
            "id": "plan",
            "label": "Plan",
            "status": "current"
          }
        ],
        "current": "plan",
        "state": "ready"
      },
      "solo": {
        "heading": "Just me",
        "variant": "outline",
        "interactive": true,
        "state": "ready"
      },
      "team": {
        "heading": "My team",
        "variant": "outline",
        "interactive": true,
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
    "Use for an onboarding step choosing between a small number of substantially different paths."
  ],
  alternatives: [
    "step-with-selection-chips"
  ],
});
