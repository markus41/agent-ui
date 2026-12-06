import { defineRecipe } from '../define.js';

/**
 * Prompt with actions — A composer with the sources it read and quick suggestions beside it.
 */
export const recipe = defineRecipe({
  name: "prompt-with-actions",
  title: "Prompt with actions",
  summary: "A composer with editable grounding choices, explicit scope, and sources from the last answer.",
  group: "agent",
  category: "ai-prompt",
  uses: [
    "aui-banner",
    "aui-choice-row",
    "aui-prompt-composer",
    "aui-source-chips",
    "aui-stack"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-banner id="scope"></aui-banner>
  <aui-choice-row id="context"></aui-choice-row>
  <aui-prompt-composer id="composer"></aui-prompt-composer>
  <aui-source-chips id="sources"></aui-source-chips>
  <aui-choice-row id="suggestions"></aui-choice-row>
</aui-stack>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "direction": "column",
        "gap": "4"
      },
      "composer": {
        "value": "",
        "label": "Ask a question",
        "placeholder": "Ask about this workspace…",
        "sendLabel": "Send",
        "state": "ready"
      },
      "scope": {
        "message": "Workspace scope. Selected files guide the next answer; they do not restrict access to only those files.",
        "tone": "info",
        "state": "ready"
      },
      "context": {
        "label": "Files to include with the next question",
        "options": [
          { "value": "doc-1", "label": "Q3 roadmap.docx", "description": "Workspace file" },
          { "value": "doc-2", "label": "Release notes", "description": "Workspace file" }
        ],
        "value": ["doc-1"],
        "multiple": true,
        "state": "ready"
      },
      "sources": {
        "sources": [
          {
            "id": "doc-1",
            "kind": "document",
            "label": "Q3 roadmap.docx"
          },
          {
            "id": "doc-2",
            "kind": "page",
            "label": "Release notes"
          }
        ],
        "label": "Sources used in the last answer",
        "state": "ready"
      },
      "suggestions": {
        "label": "Suggested follow-ups",
        "options": [
          {
            "label": "Summarize the roadmap",
            "value": "summarize"
          },
          {
            "label": "List open risks",
            "value": "risks"
          }
        ],
        "value": [],
        "multiple": true,
        "state": "ready"
      },
      },
    },
  ],
  states: [
    "ready",
    "loading",
    "empty"
  ],
  whenToUse: [
    "Use for the composer that starts a new agent turn, once sources or suggestions already exist.",
    "Bind context choices to host-validated file handles and send-time grounding. Pass the accepted selection back; a choice event alone does not enforce scope.",
    "Replace the scope notice only with host-confirmed enforcement facts. Keep last-answer citations separate from next-turn selection; unpinning does not erase earlier conversation memory."
  ],
  alternatives: [
    "prompt-centered-empty"
  ],
});
