import { defineRecipe } from '../define.js';

/**
 * Dashboard — Headline numbers, a trend, and the records behind them.
 */
export const recipe = defineRecipe({
  name: "dashboard",
  title: "Dashboard",
  summary: "Headline numbers, a trend, and the records behind them.",
  group: "application",
  category: "data",
  uses: [
    "aui-chart",
    "aui-data-grid",
    "aui-grid",
    "aui-stack",
    "aui-stat-tile"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-grid id="tiles">
    <aui-stat-tile id="active"></aui-stat-tile>
    <aui-stat-tile id="churn"></aui-stat-tile>
  </aui-grid>
  <aui-chart id="trend"></aui-chart>
  <aui-data-grid id="accounts"></aui-data-grid>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "4"
      },
      "tiles": {
        "state": "ready",
        "columns": "2",
        "gap": "3"
      },
      "active": {
        "label": "Active accounts",
        "value": "1,204",
        "delta": 3.2,
        "polarity": "up-is-good",
        "caption": "vs last week",
        "state": "ready"
      },
      "churn": {
        "label": "Churn",
        "value": "1.1%",
        "delta": -0.3,
        "polarity": "up-is-bad",
        "caption": "vs last week",
        "state": "ready"
      },
      "trend": {
        "kind": "line",
        "label": "Weekly sessions",
        "categories": [
          "Mon",
          "Tue",
          "Wed",
          "Thu",
          "Fri"
        ],
        "series": [
          {
            "name": "Sessions",
            "values": [
              120,
              132,
              101,
              134,
              190
            ]
          }
        ],
        "state": "ready"
      },
      "accounts": {
        "columns": [
          {
            "key": "name",
            "label": "Account"
          },
          {
            "key": "status",
            "label": "Status",
            "kind": "badge"
          }
        ],
        "rows": [
          {
            "name": "Acme Corp",
            "status": "Active"
          },
          {
            "name": "Globex",
            "status": "Trial"
          }
        ],
        "label": "Accounts",
        "state": "ready"
      },
      },
    },
    {
      name: 'chat-summary',
      html: `<aui-stack id="root">
  <aui-stat-tile id="active"></aui-stat-tile>
  <aui-stat-tile id="churn"></aui-stat-tile>
</aui-stack>`,
      data: {
        root: { state: 'ready', direction: 'column', gap: '3' },
        active: { label: 'Active accounts', value: '1,204', delta: 3.2, polarity: 'up-is-good', caption: 'Sample data · vs last week', state: 'ready' },
        churn: { label: 'Churn', value: '1.1%', delta: -0.3, polarity: 'up-is-bad', caption: 'Sample data · vs last week', state: 'ready' },
      },
    },
  ],
  states: [
    "ready",
    "loading"
  ],
  whenToUse: [
    "Use for a landing overview combining headline numbers, a trend and the records behind them.",
    "Use chat-summary for a narrow inline result, including the Agent Workbench recipe gallery."
  ],
});
