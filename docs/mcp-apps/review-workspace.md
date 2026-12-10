# Run the review workspace MCP Apps

Open the [MCP App library](../../catalog/mcp-library/) to search the whole component catalog and try the review queue and its companion apps. This browser host uses fictional data, shows the associated `ui://` resource, and keeps the text answer available beside each iframe.

## Install the example

Generate the documents and package artifacts in the Kit checkout with `pnpm build:widgets && pnpm pack:packages`. Use the [quick-start install commands](quick-start.md#run-the-badge-app-with-the-mcp-sdk) in a separate consumer directory. Copy all of `examples/mcp-workspace/*.mjs` into that directory and configure your MCP client to start the server over stdio:

```sh
node /absolute/path/to/consumer/server.mjs /absolute/path/to/agent-ui-kit/artifacts/widgets
```

The server registers view tools from the generated manifest. When a client advertises MCP Apps HTML, it can follow the tool’s `_meta.ui.resourceUri` and read the corresponding document. A text-only client can call the same view tool and read its answer. The server checks catalog props before returning a component result.

Every catalog component has an app. The workflow tools below use their own fixtures. Other components have a `preview_catalog_<component>` tool, for example `preview_catalog_badge`, whose data comes from the component's default catalog example. These tools render a sandboxed preview and share the same sample values in their text response. They do not grant host capabilities.

## Edit a sample draft

In the MCP App library, choose **Document drafting studio**, **Workbook drafting studio**, or **Presentation drafting studio**. Open the editor and change a paragraph, cell, or slide. **Save session draft** keeps the edit for this app session. **Discard edits** restores the last session draft. Closing or switching apps ends that session.

Set **Motion** to **System**, **Reduced**, or **Off**. The inspector and draft receipt use the same duration and easing tokens as the catalog. The browser's reduced-motion preference takes precedence for both effects.

The sample views use the same controlled builder events as a product integration. The host remains responsible for persistence, file generation, and permissions.

## Try a task

| Tool | What it opens |
| --- | --- |
| `show_review_queue` | A composed narrow review queue with an interactive team picker. |
| `show_backlog_summary` | A team’s backlog count. |
| `list_next_reviews` | Upcoming reviews with due dates and reviewers. |
| `show_review_activity` | A review packet’s recent activity. |
| `show_review_checklist` | Required checks and their states. |
| `show_packet_progress` | The number of completed checks. |
| `find_review_documents` | Reviews matching a packet ID or title. |
| `show_review_sources` | The reference titles for a packet. |
| `read_review_brief` | The reviewer’s instructions. |
| `show_dispatch_embedded_workday` | One app for the Inbox, Work, Day, Agreements, Connections, and Filing. |
| `show_dispatch_workday_availability` | The West Dock handoff attendees’ work hours and free or busy slots. |
| `read_workspace_quotas` | Storage and export usage, including the amount over quota. |
| `read_contact_import_results` | Imported, duplicate, and rejected rows, with instructions for correcting the rejected rows. |
| `list_dispatch_unfiled_evidence` | Local sample files waiting to be filed and their suggested folders. |
| `show_dispatch_overnight_handoff` | The local start and next-day end of a sample handoff. |
| `review_harbor_remaining_formula` | The accepted value and proposal for a sample workbook cell. |
| `compare_west_dock_receipt_paragraph` | The accepted and proposed wording for a sample report paragraph. |
| `read_west_dock_report_pages` | The accepted text of a rendered report after a refresh failure. |
| `read_west_dock_slide_notes` | The order and speaker notes of the sample handoff deck. |
| `read_dispatch_decision` | The question waiting on the Harbor dispatch reviewer. |
| `read_evidence_revision` | Source, exact base and proposed revisions, and review boundary. |
| `compare_dispatch_change` | The original and proposed hold labels in a read-only diff. |
| `read_evidence_verdict` | The verified count and scope still missing evidence. |
| `read_dispatch_workspace` | The active task, owner, environment, and saved view. |
| `browse_dispatch_projects` | An expandable hierarchy of sample repositories. |
| `read_worktree_ownership` | The ref and current owner of a held worktree. |
| `read_dispatch_run_status` | The completed review run and its remaining evidence scope. |
| `read_dispatch_commit` | The sample commit title, full revision, author, and date. |
| `read_dispatch_agent_result` | The task, its exact source and revision, and four individual checks. |
| `read_dispatch_connection` | The sample review host, connection state, and granted access. |
| `read_dispatch_capabilities` | Which read-only review capabilities are ready. |
| `read_dispatch_notification` | The latest sample completion with its source and elapsed time. |
| `read_discovery_brief` | A sample interview agenda, goal, and participants. |
| `read_discovery_calendar` | The source calendar and event used for prefill. |
| `read_discovery_transcription_status` | The simulated outage and the available typed-notes workflow. |
| `read_discovery_interview_transcript` | The sample returns interview with the speaker and timestamp for each turn. |
| `read_discovery_capture_files` | The names and readiness of the West Dock audio and transcript fixtures. |
| `read_discovery_operator_note` | The fictional note available in the Live Discovery operator notepad. |
| `read_discovery_returns_process` | The returns approval steps and the transcript timestamp behind each. |
| `read_discovery_meeting_decisions` | The sample agreement and proposed change, with their source timestamps. |
| `list_discovery_meetings` | The sample meeting directory, including dates, participants and status. |

Start with `show_review_queue` for Operations, then select Research inside the loaded app. The separately declared `get_review_queue_count` action reads the new team’s count. In the browser library, open **Host settings** and change the host theme while Research is selected. Clear **Allow read-only app updates** to pause team switching while keeping the last count. Turn the permission back on to switch teams again.

Open **Dispatch workday** and choose one of its six views. The app-only `get_dispatch_workday_pane` action reads that view from the same fixtures as the website. A text-only client can pass the view ID as `pane` to `show_dispatch_embedded_workday`. In the browser library, **About this app** links to the corresponding website example for actions such as replying or filing.

Open **Review document search** to try the same lookup used by `find_review_documents`. Search for a packet title or ID. Matches show the title, team, due date, and reviewer. Expand **Packet ID** to see the identifier, or **Text answer** to read the MCP text response.

Compare current usage with fixed limits in [Workspace quotas](../../catalog/mcp-library/?app=read_workspace_quotas). See how to recover rejected rows in [Contact import results](../../catalog/mcp-library/?app=read_contact_import_results). Both apps use the data from their catalog recipes for the sandbox and the text answer.

These examples read fictional data. A production host owns authorization, resource delivery, and any user approval before a write. See [App tools](app-tools.md), [The sandbox proxy](sandbox-proxy.md), and [Host context](host-context.md).
