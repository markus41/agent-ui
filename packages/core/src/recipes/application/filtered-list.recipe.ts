import { defineRecipe } from '../define.js';

/**
 * Filtered list — A record list narrowed by a filter, with paging.
 */
export const recipe = defineRecipe({
  name: "filtered-list",
  title: "Filtered list",
  summary: "A record list narrowed by a filter, with paging.",
  group: "application",
  category: "data",
  uses: [
    "aui-filter-bar",
    "aui-list-row",
    "aui-pagination",
    "aui-stack"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-filter-bar id="filter"></aui-filter-bar>
  <aui-list-row id="row-1"></aui-list-row>
  <aui-list-row id="row-2"></aui-list-row>
  <aui-pagination id="pages"></aui-pagination>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "2"
      },
      "filter": {
        "options": [
          {
            "id": "all",
            "label": "All",
            "count": 42
          },
          {
            "id": "active",
            "label": "Active",
            "count": 30
          }
        ],
        "selected": "active",
        "label": "Filter accounts",
        "showCounts": true,
        "state": "ready"
      },
      "row-1": {
        "title": "Acme Corp",
        "meta": "Enterprise",
        "state": "ready"
      },
      "row-2": {
        "title": "Globex",
        "meta": "Growth",
        "state": "ready"
      },
      "pages": {
        "page": 1,
        "pageCount": 3,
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
    "Use for a long record list a person narrows down and pages through."
  ],
});
