import { defineRecipe } from '../define.js';

/**
 * Parameter field — One documented input field, label, hint and all.
 */
export const recipe = defineRecipe({
  name: "parameter-field",
  title: "Parameter field",
  summary: "One documented input field, label, hint and all.",
  group: "documentation",
  category: "documentation",
  uses: [
    "aui-field",
    "aui-text-input"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-field id="root">
  <aui-text-input id="input"></aui-text-input>
</aui-field>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "label": "API base URL",
        "hint": "Include the protocol, e.g. https://api.example.com"
      },
      "input": {
        "value": "",
        "label": "API base URL",
        "placeholder": "https://api.example.com",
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
    "Use in reference documentation to show one field and the guidance that goes with it."
  ],
});
