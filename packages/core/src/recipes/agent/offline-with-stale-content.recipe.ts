import { defineRecipe } from '../define.js';

/**
 * Offline with stale content — The last known run status, kept on screen while the connection is down.
 */
export const recipe = defineRecipe({
  name: "offline-with-stale-content",
  title: "Offline with stale content",
  summary: "The last known run status, kept on screen while the connection is down.",
  group: "agent",
  category: "tool-runs",
  uses: [
    "aui-banner",
    "aui-stack",
    "aui-tool-call-card"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-banner id="notice"></aui-banner>
  <aui-tool-call-card id="call"></aui-tool-call-card>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "3"
      },
      "notice": {
        "message": "You are offline. Showing the last known status.",
        "tone": "warning",
        "state": "ready"
      },
      "call": {
        "toolName": "run_migration",
        "phase": "running",
        "summary": "Apply migration 0042_add_index.",
        "state": "offline"
      },
      },
    },
  ],
  states: [
    "ready",
    "offline"
  ],
  whenToUse: [
    "Use to keep the last known state of a run visible rather than blank while the connection is down."
  ],
});
