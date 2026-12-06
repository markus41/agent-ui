import { defineRecipe } from '../define.js';

/**
 * Sidebar with groups — A workspace sidebar: the current person, then grouped navigation.
 */
export const recipe = defineRecipe({
  name: "sidebar-with-groups",
  title: "Sidebar with groups",
  summary: "A workspace sidebar: the current person, then grouped navigation.",
  group: "application",
  category: "navigation",
  uses: [
    "aui-box",
    "aui-nav-item",
    "aui-stack",
    "aui-user-card"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-box id="root">
  <aui-stack id="body">
    <aui-user-card id="user"></aui-user-card>
    <aui-nav-item id="inbox"></aui-nav-item>
    <aui-nav-item id="settings"></aui-nav-item>
  </aui-stack>
</aui-box>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "surface": "soft",
        "pad": "3"
      },
      "body": {
        "state": "ready",
        "direction": "column",
        "gap": "2"
      },
      "user": {
        "name": "Ada Lovelace",
        "email": "ada@example.com",
        "state": "ready"
      },
      "inbox": {
        "label": "Inbox",
        "active": true,
        "count": 3,
        "state": "ready"
      },
      "settings": {
        "label": "Settings",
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
    "Use for the primary navigation rail of a workspace application."
  ],
});
