import { defineRecipe } from '../define.js';

/**
 * Transcript with artifacts — A conversation with a generated file it produced.
 */
export const recipe = defineRecipe({
  name: "transcript-with-artifacts",
  title: "Transcript with artifacts",
  summary: "A conversation with a generated file it produced.",
  group: "agent",
  category: "transcripts",
  uses: [
    "aui-artifact-preview",
    "aui-stack",
    "aui-transcript"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-transcript id="transcript"></aui-transcript>
  <aui-artifact-preview id="artifact"></aui-artifact-preview>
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
            "content": "Export this as a spreadsheet."
          },
          {
            "id": "a1",
            "speaker": "agent",
            "at": "2026-09-03T10:00:05Z",
            "content": "Here is the export.",
            "status": "complete"
          }
        ],
        "state": "ready"
      },
      "artifact": {
        "title": "Q3 summary.xlsx",
        "description": "One row per account, grouped by region.",
        "artifactType": "spreadsheet",
        "sizeLabel": "48 KB",
        "status": "ready",
        "downloadable": true,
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
    "Use when the agent’s reply produced a file a person can open or download."
  ],
});
