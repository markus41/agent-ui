import { defineRecipe } from '../define.js';

/**
 * Example preview — A worked example switching between a few named variants.
 */
export const recipe = defineRecipe({
  name: "example-preview",
  title: "Example preview",
  summary: "A worked example switching between a few named variants.",
  group: "documentation",
  category: "documentation",
  uses: [
    "aui-card",
    "aui-stack",
    "aui-tabs"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-tabs id="tabs"></aui-tabs>
  <aui-card id="example"></aui-card>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "3"
      },
      "tabs": {
        "tabs": [
          {
            "id": "default",
            "label": "Default"
          },
          {
            "id": "compact",
            "label": "Compact"
          }
        ],
        "current": "default",
        "state": "ready"
      },
      "example": {
        "heading": "Default",
        "variant": "outline",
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
    "Use in documentation to show a component under a small named set of variants."
  ],
});
