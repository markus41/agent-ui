/**
 * The runs, payloads and widgets the dojo ships with.
 *
 * The scenario corpus is another lane's contract and, as of `ad999e2`, does not
 * exist on this branch. A protocol simulator whose every tab is blank until
 * somebody else's file lands is not a simulator, so each tab carries one
 * built-in example that exercises the same real code path a published scenario
 * will: the same store, the same `parseA2UIMessage`, the same host plan.
 *
 * These are NOT a shadow corpus. They are one worked example per tab, and the
 * scenario list says plainly which of the two a person is looking at. When the
 * index lands, the published scenarios appear beside these and nothing here has
 * to move.
 *
 * Every AG-UI event below is the vocabulary `packages/ag-ui/src/reducer.ts`
 * actually handles, read from that file and from the five fixtures that survived
 * the revert in `fixtures/ag-ui/`.
 */

/** The built-in run: a tool call that needs approval, gets it, and completes. */
export const BUILTIN_RUN: readonly unknown[] = Object.freeze([
  { type: 'RUN_STARTED', threadId: 'thread-dojo', runId: 'run-dojo', timestamp: 1 },
  { type: 'STEP_STARTED', stepName: 'Read the account' },
  { type: 'TEXT_MESSAGE_START', messageId: 'ask', role: 'user' },
  { type: 'TEXT_MESSAGE_CONTENT', messageId: 'ask', delta: 'Refund the duplicate charge on Northwind.' },
  { type: 'TEXT_MESSAGE_END', messageId: 'ask' },
  { type: 'REASONING_START', messageId: 'plan' },
  { type: 'REASONING_MESSAGE_START', messageId: 'plan:1', role: 'reasoning' },
  { type: 'REASONING_MESSAGE_CONTENT', messageId: 'plan:1', delta: 'Two charges on the same day ' },
  { type: 'REASONING_MESSAGE_CONTENT', messageId: 'plan:1', delta: 'for the same amount.' },
  { type: 'REASONING_MESSAGE_END', messageId: 'plan:1' },
  { type: 'REASONING_END', messageId: 'plan' },
  { type: 'STEP_FINISHED', stepName: 'Read the account' },
  { type: 'STEP_STARTED', stepName: 'Issue the refund' },
  {
    type: 'STATE_SNAPSHOT',
    snapshot: { revision: 1, approvals: { 'call-1': { status: 'pending', requestedAt: '2026-09-03T09:00:00Z' } } },
  },
  { type: 'TOOL_CALL_START', toolCallId: 'call-1', toolCallName: 'issue_refund' },
  { type: 'TOOL_CALL_ARGS', toolCallId: 'call-1', delta: '{"account":"northwind",' },
  { type: 'TOOL_CALL_ARGS', toolCallId: 'call-1', delta: '"amount":120}' },
  { type: 'TOOL_CALL_END', toolCallId: 'call-1' },
  {
    type: 'STATE_DELTA',
    delta: [
      { op: 'replace', path: '/approvals/call-1/status', value: 'approved' },
      { op: 'add', path: '/approvals/call-1/decidedBy', value: 'the person at the dojo' },
      { op: 'replace', path: '/revision', value: 2 },
    ],
  },
  { type: 'TOOL_CALL_RESULT', messageId: 'result-1', toolCallId: 'call-1', content: '{"refunded":true}' },
  { type: 'TEXT_MESSAGE_START', messageId: 'answer', role: 'assistant' },
  { type: 'TEXT_MESSAGE_CONTENT', messageId: 'answer', delta: 'Refunded $120 to Northwind.' },
  { type: 'TEXT_MESSAGE_END', messageId: 'answer' },
  { type: 'STEP_FINISHED', stepName: 'Issue the refund' },
  { type: 'RUN_FINISHED', threadId: 'thread-dojo', runId: 'run-dojo', timestamp: 9, outcome: { type: 'success' } },
]);

/**
 * The built-in A2UI payload.
 *
 * `SurfaceShell` at the root, because that is what the shipped Effect host
 * requires of a surface (`packages/a2ui/src/browser/runtime.ts`) and a sample
 * that would fail there is a sample that teaches the wrong shape. The catalog
 * ids are the real registered component names — an unknown one is refused by
 * the runtime, which is itself worth seeing, so the "malformed" control injects
 * exactly that.
 */
export const BUILTIN_A2UI_PAYLOAD = [
  {
    version: 'v1.0',
    createSurface: {
      surfaceId: 'dojo-surface',
      sendDataModel: false,
      components: [
        {
          id: 'root',
          component: 'SurfaceShell',
          state: 'ready',
          displayMode: 'inline',
          toolName: 'issue_refund',
          children: ['card'],
        },
        {
          id: 'card',
          component: 'ApprovalCard',
          title: 'Refund $120 to Northwind',
          description: 'A duplicate charge was found on 3 September. This refunds the second one.',
          risk: 'moderate',
          effects: ['Moves $120 out of the operating account', 'Emails the account contact'],
          decision: 'pending',
          state: 'ready',
        },
      ],
      dataModel: {},
    },
  },
] as const;

/** One `ui://` widget the MCP Apps tab can frame, described the way a server would. */
export type BuiltinWidget = {
  readonly id: string;
  /** The document served under the frames route; the build emits it and lists it. */
  readonly file: string;
  readonly uri: string;
  readonly name: string;
  readonly summary: string;
  /** Capability ids the resource declares it wants. */
  readonly requested: readonly string[];
  /** What the host has granted before the person decides anything. Empty, always. */
  readonly granted: readonly string[];
};

/**
 * The widget catalogue.
 *
 * Three documents, because three is what makes the tab a demonstration rather
 * than a screenshot: one that starts and behaves, one that asks for something it
 * has not been given, and one that breaks. `fixtures/mcp-apps/app-host/` holds
 * L4's own equivalents; these are the dojo's, served from its own route, so the
 * two lanes never write to one directory.
 */
export const BUILTIN_WIDGETS: readonly BuiltinWidget[] = Object.freeze([
  {
    id: 'benign',
    file: 'frames/benign.html',
    uri: 'ui://aui-dojo/benign',
    name: 'Order summary',
    summary: 'Reports ready, asks for nothing, and renders its own content.',
    requested: [],
    granted: [],
  },
  {
    id: 'capability',
    file: 'frames/capability.html',
    uri: 'ui://aui-dojo/capability',
    name: 'Export to clipboard',
    summary: 'Asks the host for clipboard access it has not been granted.',
    requested: ['write-clipboard-on-grant', 'read-workspace-state'],
    granted: [],
  },
  {
    id: 'crashing',
    file: 'frames/crashing.html',
    uri: 'ui://aui-dojo/crashing',
    name: 'Broken importer',
    summary: 'Reports its own failure, so containment is visible rather than described.',
    requested: ['read-selected-files'],
    granted: [],
  },
]);
