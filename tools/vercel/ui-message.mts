import { Effect, Option, Schema } from 'effect';
import {
  AG_UI_LIMITS,
  createAgentRunStore,
  readSseResponse,
  type AgentRunStore,
} from '@ahling_dev/agent-ui-ag-ui';

const id = Schema.NonEmptyString.check(Schema.isMaxLength(256));
const partSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal('text-start'), id }),
  Schema.Struct({ type: Schema.Literal('text-delta'), id, delta: Schema.String }),
  Schema.Struct({ type: Schema.Literal('text-end'), id }),
  Schema.Struct({ type: Schema.Literal('reasoning-start'), id }),
  Schema.Struct({ type: Schema.Literal('reasoning-delta'), id, delta: Schema.String }),
  Schema.Struct({ type: Schema.Literal('reasoning-end'), id }),
  Schema.Struct({ type: Schema.Literal('tool-input-available'), toolCallId: id, toolName: id, input: Schema.Unknown }),
  Schema.Struct({ type: Schema.Literal('tool-output-available'), toolCallId: id, output: Schema.Unknown }),
  Schema.Struct({ type: Schema.Literal('tool-output-error'), toolCallId: id, errorText: Schema.String }),
  Schema.Struct({
    type: Schema.Literal('tool-approval-request'), toolCallId: id, approvalId: id,
    reason: Schema.optionalKey(Schema.String), isAutomatic: Schema.optionalKey(Schema.Boolean), approvalDescriptor: Schema.optionalKey(Schema.Unknown),
  }),
  Schema.Struct({ type: Schema.Literal('error'), errorText: Schema.String }),
  Schema.Struct({ type: Schema.Literal('abort'), reason: Schema.optionalKey(Schema.String) }),
  Schema.Struct({ type: Schema.Literal('finish') }),
]);

type Part = typeof partSchema.Type;
export type ApprovalRequest = Extract<Part, { type: 'tool-approval-request' }>;
type TerminalPart = Extract<Part, { type: 'finish' | 'abort' | 'error' }>;
type MessagePart = Exclude<Part, ApprovalRequest | TerminalPart>;

const decodePart = Schema.decodeUnknownOption(partSchema);
const decodeKind = Schema.decodeUnknownSync(Schema.Struct({ type: Schema.String }));
const framingParts = new Set(['start', 'start-step', 'finish-step', 'tool-input-start', 'tool-input-delta']);

function isTerminal(part: Part): part is TerminalPart {
  return part.type === 'finish' || part.type === 'abort' || part.type === 'error';
}

function dispatchText(store: AgentRunStore, part: MessagePart): boolean {
  switch (part.type) {
    case 'text-start':
      store.dispatch({ type: 'TEXT_MESSAGE_START', messageId: part.id, role: 'assistant' });
      return true;
    case 'text-delta':
      store.dispatch({ type: 'TEXT_MESSAGE_CONTENT', messageId: part.id, delta: part.delta });
      return true;
    case 'text-end':
      store.dispatch({ type: 'TEXT_MESSAGE_END', messageId: part.id });
      return true;
    case 'reasoning-start':
      store.dispatch({ type: 'REASONING_START', messageId: part.id });
      store.dispatch({ type: 'REASONING_MESSAGE_START', messageId: part.id, role: 'reasoning' });
      return true;
    case 'reasoning-delta':
      store.dispatch({ type: 'REASONING_MESSAGE_CONTENT', messageId: part.id, delta: part.delta });
      return true;
    case 'reasoning-end':
      store.dispatch({ type: 'REASONING_MESSAGE_END', messageId: part.id });
      store.dispatch({ type: 'REASONING_END', messageId: part.id });
      return true;
    default:
      return false;
  }
}

function dispatchTool(store: AgentRunStore, part: MessagePart): void {
  switch (part.type) {
    case 'tool-input-available':
      store.dispatch({ type: 'TOOL_CALL_START', toolCallId: part.toolCallId, toolCallName: part.toolName });
      store.dispatch({ type: 'TOOL_CALL_ARGS', toolCallId: part.toolCallId, delta: JSON.stringify(part.input ?? {}) });
      store.dispatch({ type: 'TOOL_CALL_END', toolCallId: part.toolCallId });
      break;
    case 'tool-output-available':
      store.dispatch({
        type: 'TOOL_CALL_RESULT', toolCallId: part.toolCallId, messageId: `result:${part.toolCallId}`,
        content: typeof part.output === 'string' ? part.output : JSON.stringify(part.output ?? null),
      });
      break;
    case 'tool-output-error':
      store.dispatch({
        type: 'TOOL_CALL_RESULT', toolCallId: part.toolCallId, messageId: `result:${part.toolCallId}`,
        content: JSON.stringify({ error: part.errorText }),
      });
      break;
  }
}

function finish(
  store: AgentRunStore,
  identity: { threadId: string; runId: string },
  part: TerminalPart | undefined,
  approvals: readonly ApprovalRequest[],
) {
  if (part?.type === 'finish') {
    const interrupts = pendingInterrupts(store, approvals);
    const outcome = interrupts.length > 0 ? { type: 'interrupt', interrupts } : { type: 'success' };
    return store.dispatch({ type: 'RUN_FINISHED', ...identity, outcome });
  }
  if (part?.type === 'abort') {
    return store.dispatch({ type: 'RUN_FINISHED', ...identity, outcome: { type: 'cancelled' } });
  }
  if (part?.type === 'error') return store.dispatch({ type: 'RUN_ERROR', message: part.errorText });
  return store.failTransport('UI Message stream ended before finish, abort or error.');
}

function pendingInterrupts(store: AgentRunStore, approvals: readonly ApprovalRequest[]) {
  const waiting = new Set(store.getSnapshot().toolCalls.filter(tool => tool.status === 'waiting').map(tool => tool.id));
  return approvals.filter(approval => !approval.isAutomatic && waiting.has(approval.toolCallId))
    .map(approval => ({
      id: approval.approvalId, reason: 'tool_call', toolCallId: approval.toolCallId,
      ...(approval.reason === undefined ? {} : { message: approval.reason }),
    }));
}

function parseFrame(frame: string, unsupported: Set<string>): Part | undefined {
  const payload: unknown = JSON.parse(frame);
  const parsed = decodePart(payload);
  if (Option.isSome(parsed)) return parsed.value;
  const { type } = decodeKind(payload);
  if (!framingParts.has(type)) unsupported.add(type);
  return undefined;
}

/** Example integration for a host-owned AI SDK UI Message Stream response. */
export function replayUiMessages(response: Response, identity: { threadId: string; runId: string }) {
  return Effect.tryPromise(async signal => {
    if (response.headers.get('x-vercel-ai-ui-message-stream') !== 'v1') {
      await response.body?.cancel();
      throw new Error('Expected a Vercel UI Message Stream v1 response.');
    }
    const store = createAgentRunStore();
    store.dispatch({ type: 'RUN_STARTED', ...identity });
    const approvals: ApprovalRequest[] = [];
    const unsupported = new Set<string>();
    let terminal: TerminalPart | undefined;
    let frames = 0;
    for await (const frame of readSseResponse(response, signal)) {
      if (frame === '[DONE]') break;
      frames += 1;
      if (frames > AG_UI_LIMITS.maxEventBatchSize) throw new Error('UI Message recording exceeds the example frame limit.');
      const part = parseFrame(frame, unsupported);
      if (!part) continue;
      if (isTerminal(part)) {
        terminal = part;
        break;
      }
      if (part.type === 'tool-approval-request') approvals.push(part);
      else if (!dispatchText(store, part)) dispatchTool(store, part);
    }
    return { snapshot: finish(store, identity, terminal, approvals), approvals, unsupported: [...unsupported] };
  });
}
