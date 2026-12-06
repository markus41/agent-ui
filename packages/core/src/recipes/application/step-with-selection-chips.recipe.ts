import { defineRecipe } from '../define.js';

/**
 * Step with selection chips — One onboarding step asking a person to pick from a short list.
 */
export const recipe = defineRecipe({
  name: "step-with-selection-chips",
  title: "Step with selection chips",
  summary: "One onboarding step asking a person to pick from a short list.",
  group: "application",
  category: "onboarding",
  uses: [
    "aui-choice-row",
    "aui-stack",
    "aui-stepper"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-stepper id="stepper"></aui-stepper>
  <aui-choice-row id="choice"></aui-choice-row>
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
            "id": "preferences",
            "label": "Preferences",
            "status": "current"
          },
          {
            "id": "invite",
            "label": "Invite",
            "status": "pending"
          }
        ],
        "current": "preferences",
        "state": "ready"
      },
      "choice": {
        "label": "What matters most to your team?",
        "options": [
          {
            "label": "Speed",
            "value": "speed"
          },
          {
            "label": "Accuracy",
            "value": "accuracy"
          },
          {
            "label": "Cost",
            "value": "cost"
          }
        ],
        "value": [],
        "multiple": true,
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
    "Use for an onboarding step where a person picks preferences from a short, fully visible list."
  ],
});
