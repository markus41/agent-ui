import { defineRecipe } from '../define.js';

/**
 * Transcript with reasoning panel — A conversation with the agent’s own reasoning available alongside it.
 */
export const recipe = defineRecipe({
  name: "transcript-with-reasoning-panel",
  title: "Transcript with reasoning panel",
  summary: "A conversation with the agent’s own reasoning available alongside it.",
  group: "agent",
  category: "transcripts",
  uses: [
    "aui-reasoning-panel",
    "aui-stack",
    "aui-transcript"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-transcript id="transcript"></aui-transcript>
  <aui-reasoning-panel id="reasoning"></aui-reasoning-panel>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "3"
      },
      "transcript": {
        "label": "Conversation",
        "entries": [
          {
            "id": "u1",
            "speaker": "user",
            "at": "2026-09-03T10:00:00Z",
            "content": "What changed in the last release?"
          },
          {
            "id": "a1",
            "speaker": "agent",
            "at": "2026-09-03T10:00:05Z",
            "content": "Three fixes and one new export.",
            "status": "complete"
          }
        ],
        "state": "ready"
      },
      "reasoning": {
        "label": "How this answer was reached",
        "summary": "Read the changelog and grouped entries by type.",
        "detail": "Checked CHANGELOG.md, then grouped fixes, features and breaking changes.",
        "open": false,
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
    "Use when a person may want to inspect why the agent answered the way it did."
  ],
});
