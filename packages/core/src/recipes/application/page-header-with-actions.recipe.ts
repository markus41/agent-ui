import { defineRecipe } from '../define.js';

/**
 * Page header with actions — A page title, its identifiers, and the control that acts on it.
 */
export const recipe = defineRecipe({
  name: "page-header-with-actions",
  title: "Page header with actions",
  summary: "A page title, its identifiers, and the control that acts on it.",
  group: "application",
  category: "navigation",
  uses: [
    "aui-button",
    "aui-page-header",
    "aui-stack"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-page-header id="header"></aui-page-header>
  <aui-button id="action"></aui-button>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "3"
      },
      "header": {
        "eyebrow": "Settings",
        "title": "Integrations",
        "badges": [
          "Beta"
        ],
        "meta": [
          {
            "label": "id",
            "value": "int_0192"
          }
        ],
        "state": "ready"
      },
      "action": {
        "label": "Add integration",
        "variant": "solid",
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
    "Use to open a page or section that has exactly one page-level action."
  ],
});
