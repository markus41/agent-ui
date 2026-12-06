import { defineRecipe } from '../define.js';

/**
 * Record detail — One record’s facts and its history.
 */
export const recipe = defineRecipe({
  name: "record-detail",
  title: "Record detail",
  summary: "One record’s facts and its history.",
  group: "application",
  category: "data",
  uses: [
    "aui-fact-grid",
    "aui-stack",
    "aui-timeline"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-fact-grid id="facts"></aui-fact-grid>
  <aui-timeline id="history"></aui-timeline>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "4"
      },
      "facts": {
        "label": "Account details",
        "facts": [
          {
            "id": "plan",
            "term": "Plan",
            "value": "Enterprise"
          },
          {
            "id": "owner",
            "term": "Owner",
            "value": "Ada Lovelace"
          }
        ],
        "state": "ready"
      },
      "history": {
        "label": "Account activity",
        "entries": [
          {
            "id": "e1",
            "title": "Plan upgraded to Enterprise",
            "at": "2026-08-20T09:00:00Z",
            "tone": "success"
          },
          {
            "id": "e2",
            "title": "Owner changed to Ada Lovelace",
            "at": "2026-08-01T09:00:00Z"
          }
        ],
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
    "Use for the full-page view of one record, its facts and what happened to it over time."
  ],
});
