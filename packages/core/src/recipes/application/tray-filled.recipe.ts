import { defineRecipe } from '../define.js';

/**
 * Notification tray, filled — A short list of recent notifications.
 */
export const recipe = defineRecipe({
  name: "tray-filled",
  title: "Notification tray, filled",
  summary: "A short list of recent notifications.",
  group: "application",
  category: "notifications",
  uses: [
    "aui-card",
    "aui-list-row",
    "aui-stack"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-card id="root">
  <aui-stack id="body">
    <aui-list-row id="row-1"></aui-list-row>
    <aui-list-row id="row-2"></aui-list-row>
  </aui-stack>
</aui-card>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "heading": "Notifications"
      },
      "body": {
        "state": "ready",
        "direction": "column",
        "gap": "2"
      },
      "row-1": {
        "title": "Your export finished",
        "time": "2m ago",
        "tone": "success",
        "state": "ready"
      },
      "row-2": {
        "title": "A teammate joined",
        "time": "1h ago",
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
    "Use for the notification tray once at least one notification exists."
  ],
  alternatives: [
    "tray-empty"
  ],
});
