import { defineRecipe } from '../define.js';

/**
 * Team members — The people in a workspace, their role and their standing.
 */
export const recipe = defineRecipe({
  name: "team-members",
  title: "Team members",
  summary: "The people in a workspace, their role and their standing.",
  group: "application",
  category: "settings",
  uses: [
    "aui-card",
    "aui-members-table"
  ],
  variants: [
    {
      name: 'default',
      html: `
<aui-card id="root">
  <aui-members-table id="members"></aui-members-table>
</aui-card>
`.trim(),
      data: {
      "root": {
        "state": "ready",
        "heading": "Team members"
      },
      "members": {
        "members": [
          {
            "id": "m1",
            "name": "Ada Lovelace",
            "role": "Owner",
            "standing": "active"
          },
          {
            "id": "m2",
            "name": "Grace Hopper",
            "role": "Editor",
            "standing": "invited"
          }
        ],
        "label": "Members",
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
    "Use for the workspace-membership settings page."
  ],
});
