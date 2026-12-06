import type { AgentReasoningView, AgentRunViewModel, AgentToolCallView } from './reducer.js';

/**
 * Pure selectors over a run snapshot, for the controlled mode where the host
 * drives approvals through `STATE_SNAPSHOT` and `STATE_DELTA` instead of
 * out-of-band calls. Every function here is a total function of one snapshot:
 * no caching, no store access, no time.
 *
 * A selector that returns an array or object builds a new one per call, so a
 * `subscribeAgentRunSelector` subscription on one of them needs an equality
 * function other than the default `Object.is`.
 */

/** Where a human-in-the-loop decision has got to for one tool call. */
export type ApprovalPhase = 'pending' | 'approved' | 'rejected' | 'none';

/**
 * The documented convention: hosts write approvals into the shared run state
 * under this key, addressed by tool-call identifier.
 *
 * ```json
 * { "approvals": { "call-1": { "status": "pending" } } }
 * ```
 */
export const APPROVAL_STATE_KEY = 'approvals';

/**
 * Accepted status spellings. The three canonical phases plus the vocabularies
 * the catalog's own surfaces already speak: `approval-card` reports `denied`,
 * `tool-call-card` reports `awaiting-approval` and `declined`.
 */
const PHASE_BY_STATUS: Readonly<Record<string, ApprovalPhase>> = {
  pending: 'pending',
  'awaiting-approval': 'pending',
  approved: 'approved',
  rejected: 'rejected',
  denied: 'rejected',
  declined: 'rejected',
};

/** Fields a status may be carried under, in precedence order. */
const STATUS_FIELDS = ['status', 'decision', 'phase', 'state'] as const;

function asRecord(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function phaseFromStatus(value: unknown): ApprovalPhase | undefined {
  if (typeof value !== 'string') return undefined;
  return PHASE_BY_STATUS[value.trim().toLowerCase()];
}

/** Reads one approval marker: a status string, a boolean, or a record carrying either. */
function phaseFromMarker(marker: unknown): ApprovalPhase | undefined {
  if (typeof marker === 'boolean') return marker ? 'approved' : 'rejected';
  const direct = phaseFromStatus(marker);
  if (direct !== undefined) return direct;
  const record = asRecord(marker);
  if (record === undefined) return undefined;
  for (const field of STATUS_FIELDS) {
    const phase = phaseFromStatus(record[field]);
    if (phase !== undefined) return phase;
  }
  const approved = record['approved'];
  if (typeof approved === 'boolean') return approved ? 'approved' : 'rejected';
  return undefined;
}

function approvalsRecord(snapshot: AgentRunViewModel): Readonly<Record<string, unknown>> | undefined {
  const state = asRecord(snapshot.state);
  return state === undefined ? undefined : asRecord(state[APPROVAL_STATE_KEY]);
}

/**
 * The tool-call-level fallback: a `TOOL_CALL_RESULT` whose content parses as
 * JSON and carries an approval marker, either at its root or under `approval`.
 * Prose results never parse and are therefore never read as a decision.
 */
function phaseFromToolResult(toolCall: AgentToolCallView | undefined): ApprovalPhase | undefined {
  if (toolCall?.result === undefined) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(toolCall.result);
  } catch {
    return undefined;
  }
  const record = asRecord(parsed);
  if (record !== undefined) {
    const nested = phaseFromMarker(record['approval']);
    if (nested !== undefined) return nested;
  }
  return phaseFromMarker(parsed);
}

/** The host-owned shared state the run last committed, as written by state events. */
export function selectRunState(snapshot: AgentRunViewModel): unknown {
  return snapshot.state;
}

/** One tool call by identifier, or `undefined` when the run has not seen it. */
export function selectToolCall(
  snapshot: AgentRunViewModel,
  toolCallId: string,
): AgentToolCallView | undefined {
  return snapshot.toolCalls.find((toolCall) => toolCall.id === toolCallId);
}

/**
 * The approval phase for one tool call.
 *
 * Shared run state wins: a host that writes `state.approvals[toolCallId]` owns
 * the decision, so a stale or optimistic tool result cannot contradict it. A
 * call with no marker anywhere is `none` — the absence of an approval flow,
 * not a pending one.
 */
export function selectApprovalPhase(
  snapshot: AgentRunViewModel,
  toolCallId: string,
): ApprovalPhase {
  const approvals = approvalsRecord(snapshot);
  if (approvals !== undefined && Object.hasOwn(approvals, toolCallId)) {
    const phase = phaseFromMarker(approvals[toolCallId]);
    if (phase !== undefined) return phase;
  }
  return phaseFromToolResult(selectToolCall(snapshot, toolCallId)) ?? 'none';
}

/** One approval still waiting on a human. */
export interface PendingApprovalView {
  readonly toolCallId: string;
  /** The tool name when the run already carries the call; absent when the host announced the approval first. */
  readonly toolName?: string | undefined;
}

/**
 * Every tool call whose approval phase is `pending`, in the order the host
 * wrote them into shared state, followed by any pending marker found only on a
 * tool result.
 */
export function selectPendingApprovals(
  snapshot: AgentRunViewModel,
): readonly PendingApprovalView[] {
  const pending: PendingApprovalView[] = [];
  const seen = new Set<string>();
  const add = (toolCallId: string) => {
    if (seen.has(toolCallId)) return;
    seen.add(toolCallId);
    const toolName = selectToolCall(snapshot, toolCallId)?.name;
    pending.push({ toolCallId, ...(toolName === undefined ? {} : { toolName }) });
  };
  const approvals = approvalsRecord(snapshot);
  if (approvals !== undefined) {
    for (const [toolCallId, marker] of Object.entries(approvals)) {
      if (phaseFromMarker(marker) === 'pending') add(toolCallId);
    }
  }
  for (const toolCall of snapshot.toolCalls) {
    if (seen.has(toolCall.id)) continue;
    if (selectApprovalPhase(snapshot, toolCall.id) === 'pending') add(toolCall.id);
  }
  return pending;
}

/**
 * The visible reasoning summaries on the snapshot, whichever vocabulary the
 * agent emitted: `REASONING_` events and shimmed `THINKING_` events land in the
 * same list.
 */
export function selectReasoning(snapshot: AgentRunViewModel): readonly AgentReasoningView[] {
  return snapshot.reasoning;
}

/**
 * The text of the one assistant turn still streaming, or `''` when none is.
 *
 * A transcript renders turns that have settled; a streaming-text surface
 * renders the one that has not. The reducer already names it — a run has at
 * most one `activeTextMessageId` — so this reads that pointer rather than
 * scanning for a message whose status happens to be `streaming`, which is what
 * makes it total: an id pointing at a settled or absent message yields `''`
 * instead of a stale turn.
 *
 * Returns the raw text, unbounded. `toTranscriptEntries` bounds what it puts in
 * a transcript; a streaming surface is showing the live tail and truncating it
 * mid-stream would fight the thing it is rendering.
 */
export function activeAssistantText(snapshot: AgentRunViewModel): string {
  const id = snapshot.activeTextMessageId;
  if (id === undefined) return '';
  const active = snapshot.messages.find((message) => message.id === id);
  if (active === undefined || active.status !== 'streaming') return '';
  return active.role === 'assistant' ? active.text : '';
}
