import { defineRecipe } from '../define.js';

/**
 * Notification tray, empty — The notification tray before anything has arrived.
 */
export const recipe = defineRecipe({
  name: "tray-empty",
  title: "Notification tray, empty",
  summary: "The notification tray before anything has arrived.",
  group: "application",
  category: "notifications",
  uses: [
    "aui-card",
    "aui-empty-state"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-card id="root">
  <aui-empty-state id="empty"></aui-empty-state>
</aui-card>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "heading": "Notifications"
      },
      "empty": {
        "title": "You’re all caught up",
        "detail": "New notifications will appear here.",
        "state": "ready"
      },
      },
    },
  ],
  states: [
    "ready",
    "empty"
  ],
  whenToUse: [
    "Use for the notification tray when nothing has arrived yet."
  ],
  alternatives: [
    "tray-filled"
  ],
});
