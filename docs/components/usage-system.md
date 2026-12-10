# Compose an interface with Agent UI Kit

Choose components for the task and the space you have. These steps apply
whether you build the interface yourself or ask a coding agent to build it.

Use the [working examples](working-examples.md) to start from a complete task.

## Try the document review queue

[Open the review queue](../../examples/first-component/index.html) and choose
**Research** from the **Team** list. The count changes from 12 for Operations
to 27 for Research. Switch to **Dark** to see the same selection and count in
another theme. On a narrow screen, the count sits below the team picker.

To run the starter in your own project with the same sample data, follow the
[installation guide](using-components.md#install).

## Choose for the task

Write the job as an action. For the example, the job is “choose a team and
see its review count.” Use `aui-select` to keep the team choices in one
compact control. Put the answer in one `aui-stat-tile`. If the job changes
to comparing every team at once, show the counts together in a
`aui-data-grid`. If people need to see a short list of choices before
picking one, consider `aui-choice-row`. [Catalog selection metadata](catalog.md)

Use `whenToUse`, `doNotUse`, and `alternatives` where the catalog supplies
them. Read the props, slots, and events for the component you select. For
a composition that already exists, choose a recipe variant by what the
person needs in that placement. The `dashboard` recipe's `default` variant
shows headline metrics, a chart, and account rows for an overview.
`chat-summary` keeps two metrics in a vertical stack for an inline answer.
[Recipes and variants](recipes.md)

If you are building with a coding agent, give it the task, available width,
delivery mode, and allowed actions. On the catalog MCP server, start with
`prepare_surface` for a recipe or `search_components` for an individual
element. Review the suggested entry and its alternatives. For a
`needs-selection` response, compare candidates with `get_recipe` before
choosing a name and variant explicitly. Run the returned validation calls
with your final data before mounting the result. [Catalog MCP tools](../mcp-apps/catalog-server.md)

Every component has a **Variant** picker in its catalog example. Choose by the job the UI needs to do, then replace the sample data with the host's real data. For example, choose ActivityLine's **Indexing complete** preset to show a completed indexing run and the number of files now searchable. Use the failure preset when the host reports that the source is unreachable.

Agents can discover the same names with `get_component_examples`, then pass one back as `presentation`. For the indexing example, pass `{ "name": "ActivityLine", "presentation": "indexing-complete" }` and use the returned props. A preset can depict a host-reported outcome. The host still owns the outcome and any action that produces it.

For spacing, text size, and motion across a composition, use `theme_overrides` with the host's preferences. Preserve those preferences when the agent changes the composition.

## Lay out the control and its result

Keep a related control and result in the same group. Put the control first
in document and keyboard order, so the result follows naturally when the
layout stacks. The review queue aligns the top of the team section with
the count tile on a wide screen. At `38rem` and below, the two share one
column in the same order. Keep gaps consistent with public
`--aui-space-*` tokens and check that labels wrap at your narrowest host
width. [Token cascade](../tokens/cascade.md)

## Apply the theme and the current state

Load `@ahling_dev/agent-ui-tokens/root.css` once. Set `data-theme` on the host
root and use public `--aui-*` tokens for layout, color, and text. The
starter writes the theme to the document root. Keep component and recipe
choices tied to the task. Read theme and supported density preferences
from the host or the person's settings. [Themes](../tokens/themes.md) · [Personalization](personalization.md)

Open **Theme colors** in the docs masthead to try a preset or edit individual color and shadow tokens. **Copy CSS** gives you the current values for your host stylesheet.

Set component state from what the host knows. Use `ready` when the current
team's count is available, including a real count of zero. Use `loading`
while fetching, `streaming` when partial results arrive, `empty` when there
is no applicable data, `error` after a failed request, and `offline` when
the connection drops. If you show a last known count, mark it as stale and
keep its team visible. [Designed states](states.md)

## Connect events and own consent

In a controlled page, import the component subpaths and assign arrays and
objects as JavaScript properties. The starter sets `options` and the initial
team on the Select. Its `aui-select-changed` handler looks up the chosen
team and updates the StatTile's `value` and `caption`. For a real queue,
load the count for that team in the host and apply the current result and
state together. The host owns requests, identity, and persistence.
[Component events](events-and-parts.md)

If an action needs consent, use `aui-action-card` with the explanation in
its default slot and host-owned confirm and decline buttons in its
`actions` slot. Authorize the action in the host before executing it. Use
shadow-DOM consent controls only where the embedded widget boundary owns
consent. [Consent boundary](consent-boundary.md)

For declarative A2UI, use a host that registers this catalog. Validate the
messages against the supported wire schema and route actions to the host.
Use the matching catalog ID and package versions. [A2UI quick start](../a2ui/quick-start.md)

## Return a widget and a text result

For an embedded MCP App, a tool that reads a team's count can show the same
StatTile as the starter. Build the widget documents and register the built
`ui://aui/stat-tile` resource from the manifest so the host can read it as
`text/html;profile=mcp-app`. When the client supports MCP Apps, link the
tool to that URI with `withUiToolMetadata`. The host loads the registered
document in a sandbox and delivers the tool result to the widget.
[MCP Apps quick start](../mcp-apps/quick-start.md)

Return text that answers the question on its own, alongside structured data
for the widget. The generated widget binds declared properties from
`structuredContent`. For the Research team, use this tool result.

```json
{
  "content": [
    {
      "type": "text",
      "text": "Research has 27 documents awaiting review."
    }
  ],
  "structuredContent": {
    "label": "Awaiting review",
    "value": 27,
    "caption": "Research",
    "state": "ready"
  }
}
```

If the client does not support MCP Apps, expose the text result without UI
metadata. Check that the supported client renders the count and that the
text alone identifies both the team and the count in a text-only client.
[Widget publishing](../mcp-apps/publishing.md) · [Widget testing](../mcp-apps/testing.md)
