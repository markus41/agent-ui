import { defineRecipe } from '../define.js';

/**
 * Notification tray with filter — Notifications a person can narrow down by kind.
 */
export const recipe = defineRecipe({
  name: "tray-with-filter",
  title: "Notification tray with filter",
  summary: "Notifications a person can narrow down by kind.",
  group: "application",
  category: "notifications",
  uses: [
    "aui-card",
    "aui-filter-bar",
    "aui-list-row",
    "aui-stack"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-card id="root">
  <aui-stack id="body">
    <aui-filter-bar id="filter"></aui-filter-bar>
    <aui-list-row id="row-1"></aui-list-row>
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
      "filter": {
        "options": [
          {
            "id": "all",
            "label": "All",
            "count": 4
          },
          {
            "id": "mentions",
            "label": "Mentions",
            "count": 1
          }
        ],
        "selected": "all",
        "label": "Filter notifications",
        "showCounts": true,
        "state": "ready"
      },
      "row-1": {
        "title": "Your export finished",
        "time": "2m ago",
        "tone": "success",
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
    "Use for the notification tray once there are enough notifications to be worth narrowing down."
  ],
});
