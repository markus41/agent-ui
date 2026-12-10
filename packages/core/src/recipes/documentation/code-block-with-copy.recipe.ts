import { defineRecipe } from '../define.js';

/**
 * Code block with copy — An install command a reader can copy in one press.
 */
export const recipe = defineRecipe({
  name: "code-block-with-copy",
  title: "Code block with copy",
  summary: "An install command a reader can copy in one press.",
  group: "documentation",
  category: "documentation",
  uses: [
    "aui-card",
    "aui-clipboard"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-card id="root">
  <aui-clipboard id="command"></aui-clipboard>
</aui-card>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "heading": "Install"
      },
      "command": {
        "label": "Copy install command",
        "value": "pnpm add @ahling_dev/agent-ui-core",
        "state": "ready"
      },
      },
    },
    {
      name: 'agent-setup',
      html: `<aui-card id="root">
  <aui-clipboard id="command"></aui-clipboard>
</aui-card>`,
      data: {
        root: { state: 'ready', heading: 'Connect the UI library to your agent' },
        command: { label: 'Copy MCP server command', value: 'npx -p @ahling_dev/agent-ui-core agent-ui-kit-mcp', state: 'ready' },
      },
    },
  ],
  states: [
    "ready",
    "loading"
  ],
  whenToUse: [
    "Use in documentation for a single copyable command or snippet."
  ],
});
