import { defineRecipe } from '../define.js';

/**
 * Split shell, master-detail — A resizable record list beside the record it currently shows.
 */
export const recipe = defineRecipe({
  name: "split-shell-master-detail",
  title: "Split shell, master-detail",
  summary: "A resizable record list beside the record it currently shows.",
  group: "application",
  category: "navigation",
  uses: [
    "aui-fact-grid",
    "aui-record-header",
    "aui-record-list",
    "aui-split-shell",
    "aui-stack"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-split-shell id="root">
  <aui-record-list id="list" slot="primary"></aui-record-list>
  <aui-stack id="detail" slot="secondary">
    <aui-record-header id="record-header"></aui-record-header>
    <aui-fact-grid id="facts"></aui-fact-grid>
  </aui-stack>
</aui-split-shell>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "primaryWidth": 280
      },
      "list": {
        "label": "Accounts",
        "records": [
          {
            "id": "acc-1",
            "title": "Acme Corp",
            "meta": "Enterprise"
          },
          {
            "id": "acc-2",
            "title": "Globex",
            "meta": "Growth"
          }
        ],
        "selectable": true,
        "state": "ready"
      },
      "detail": {
        "state": "ready",
        "direction": "column",
        "gap": "3"
      },
      "record-header": {
        "title": "Acme Corp",
        "leading": "AC",
        "state": "ready"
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
            "id": "seats",
            "term": "Seats",
            "value": "240"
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
    "Use for a list of records beside the full detail of whichever one is selected."
  ],
});
