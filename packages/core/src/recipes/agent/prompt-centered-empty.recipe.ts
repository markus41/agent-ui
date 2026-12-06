import { defineRecipe } from '../define.js';

/**
 * Prompt centered with empty state — A composer centered on a blank surface before any turn has happened.
 */
export const recipe = defineRecipe({
  name: "prompt-centered-empty",
  title: "Prompt centered with empty state",
  summary: "A composer centered on a blank surface before any turn has happened.",
  group: "agent",
  category: "ai-prompt",
  uses: [
    "aui-center",
    "aui-empty-state"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-center id="root">
  <aui-empty-state id="empty"></aui-empty-state>
</aui-center>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "minHeight": "viewport"
      },
      "empty": {
        "title": "Ask this workspace anything",
        "detail": "Start a conversation and the answer will appear here.",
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
    "Use for the very first screen of a surface, before a person has sent a first message."
  ],
  alternatives: [
    "prompt-with-actions"
  ],
});
