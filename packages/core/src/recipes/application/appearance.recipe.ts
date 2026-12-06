import { defineRecipe } from '../define.js';

/**
 * Appearance settings — Density, motion and theme, bound to the personalization tokens.
 */
export const recipe = defineRecipe({
  name: "appearance",
  title: "Appearance settings",
  summary: "Density, motion and theme, bound to the personalization tokens.",
  group: "application",
  category: "settings",
  uses: [
    "aui-card",
    "aui-radio-group",
    "aui-select",
    "aui-stack",
    "aui-toggle"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-card id="root">
  <aui-stack id="body">
    <aui-radio-group id="density"></aui-radio-group>
    <aui-toggle id="motion"></aui-toggle>
    <aui-select id="theme"></aui-select>
  </aui-stack>
</aui-card>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "heading": "Appearance"
      },
      "body": {
        "state": "ready",
        "direction": "column",
        "gap": "4"
      },
      "density": {
        "name": "density",
        "label": "Density",
        "options": [
          {
            "label": "Comfortable",
            "value": "comfortable"
          },
          {
            "label": "Compact",
            "value": "compact"
          }
        ],
        "value": "comfortable",
        "state": "ready"
      },
      "motion": {
        "label": "Reduce motion",
        "checked": false,
        "state": "ready"
      },
      "theme": {
        "options": [
          {
            "label": "System",
            "value": "system"
          },
          {
            "label": "Light",
            "value": "light"
          },
          {
            "label": "Dark",
            "value": "dark"
          }
        ],
        "value": "system",
        "label": "Theme",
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
    "Use for the settings page where a person picks density, motion and theme preferences."
  ],
});
