import { defineRecipe } from '../define.js';

/**
 * Profile settings — A person’s identity and display name, with a save control.
 */
export const recipe = defineRecipe({
  name: "profile",
  title: "Profile settings",
  summary: "A person’s identity and display name, with a save control.",
  group: "application",
  category: "settings",
  uses: [
    "aui-button",
    "aui-container",
    "aui-field",
    "aui-stack",
    "aui-text-input",
    "aui-user-card"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-container id="root">
  <aui-stack id="body">
    <aui-user-card id="user"></aui-user-card>
    <aui-field id="name-field">
      <aui-text-input id="name"></aui-text-input>
    </aui-field>
    <aui-stack id="actions">
      <aui-button id="save"></aui-button>
    </aui-stack>
  </aui-stack>
</aui-container>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "width": "prose",
        "gutter": "md"
      },
      "body": {
        "state": "ready",
        "direction": "column",
        "gap": "4"
      },
      "user": {
        "name": "Ada Lovelace",
        "email": "ada@example.com",
        "state": "ready"
      },
      "name": {
        "value": "Ada Lovelace",
        "label": "Display name",
        "state": "ready"
      },
      "name-field": {
        "label": "Display name",
        "state": "ready"
      },
      "actions": {
        "direction": "row",
        "justify": "end",
        "gap": "3",
        "state": "ready"
      },
      "save": {
        "label": "Save",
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
    "Use for the page where a person edits their own name and identity.",
    "Keep identity first and Save after all edited fields. The prose-width container fits the actual content pane without adding a second card outline.",
    "In an existing host, inherit its reading preferences and theme. Keep ancillary workspace facts outside the editing column; do not stretch this form across the full desktop."
  ],
});
