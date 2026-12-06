import { defineRecipe } from '../define.js';

/**
 * Tool run timeline — The steps of a multi-step run, its most recent activity, and the call behind it.
 */
export const recipe = defineRecipe({
  name: "tool-run-timeline",
  title: "Tool run timeline",
  summary: "The steps of a multi-step run, its most recent activity, and the call behind it.",
  group: "agent",
  category: "tool-runs",
  uses: [
    "aui-activity-line",
    "aui-stack",
    "aui-task-list",
    "aui-tool-call-card"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-task-list id="tasks"></aui-task-list>
  <aui-activity-line id="activity"></aui-activity-line>
  <aui-tool-call-card id="call"></aui-tool-call-card>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "3"
      },
      "tasks": {
        "label": "Migration steps",
        "tasks": [
          {
            "id": "backup",
            "title": "Back up the database",
            "status": "completed"
          },
          {
            "id": "migrate",
            "title": "Run the migration",
            "status": "current"
          },
          {
            "id": "verify",
            "title": "Verify row counts",
            "status": "pending"
          }
        ],
        "current": "migrate",
        "state": "ready"
      },
      "activity": {
        "activity": "Running the migration",
        "phase": "working",
        "state": "ready"
      },
      "call": {
        "toolName": "run_migration",
        "phase": "running",
        "summary": "Apply migration 0042_add_index.",
        "state": "ready"
      },
      },
    },
  ],
  states: [
    "ready",
    "streaming"
  ],
  whenToUse: [
    "Use for a multi-step background run a person is watching progress on."
  ],
});
