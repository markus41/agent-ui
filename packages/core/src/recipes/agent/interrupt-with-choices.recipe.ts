import { defineRecipe } from '../define.js';

/**
 * Interrupt with choices — An agent pauses to ask which of a few paths to take.
 */
export const recipe = defineRecipe({
  name: "interrupt-with-choices",
  title: "Interrupt with choices",
  summary: "An agent pauses to ask which of a few paths to take.",
  group: "agent",
  category: "approvals",
  uses: [
    "aui-card",
    "aui-interrupt-prompt"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-card id="root">
  <aui-interrupt-prompt id="interrupt"></aui-interrupt-prompt>
</aui-card>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "heading": "Needs your input"
      },
      "interrupt": {
        "question": "Which environment should this deploy to?",
        "choices": [
          {
            "id": "staging",
            "label": "Staging"
          },
          {
            "id": "production",
            "label": "Production",
            "description": "Live traffic"
          }
        ],
        "selected": "",
        "canSubmit": false,
        "submitLabel": "Continue",
        "cancelLabel": "Cancel",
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
    "Use when the agent cannot proceed without a person picking one of a short list of paths."
  ],
});
