import {
  createAgentRunViewModel, readSseResponse, reduceAgUiEvent, safeParseAgUiEvent,
  type AgentRunViewModel,
} from '../../../packages/ag-ui/dist/index.js';

export type RunEventFrame = Readonly<{ runId: string; sequence: number; event: unknown }>;
type RunObserver = (frame: unknown) => void;

type RunPlayback = Readonly<{
  runId: string;
  sequence: number;
  model: AgentRunViewModel;
  decisionId?: string;
}>;

function frameOf(input: unknown): RunEventFrame | undefined {
  if (!input || typeof input !== 'object') return;
  if (!('runId' in input && 'sequence' in input && 'event' in input)) return;
  const { runId, sequence, event } = input;
  if (typeof runId !== 'string' || !runId || typeof sequence !== 'number' || !Number.isSafeInteger(sequence) || sequence < 1) return;
  return { runId, sequence, event };
}

function decisionId(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || !('id' in value)) return;
  return typeof value.id === 'string' && value.id.length ? value.id : undefined;
}

function acceptFrame(current: RunPlayback, input: unknown): RunPlayback {
  const frame = frameOf(input);
  if (!frame || frame.runId !== current.runId || frame.sequence !== current.sequence + 1) return current;
  const parsed = safeParseAgUiEvent(frame.event);
  if (!parsed.success) return current;
  const event = parsed.event;
  if ('runId' in event && event.runId !== current.runId) return current;
  const model = reduceAgUiEvent(current.model, event);
  const nextDecision = event.type === 'CUSTOM' && event.name === 'kit.decision-needed' ? decisionId(event.value) : undefined;
  return { runId: current.runId, sequence: frame.sequence, model, decisionId: nextDecision ?? current.decisionId };
}

export function runReceiptStore(runId: string) {
  let state: RunPlayback = { runId, sequence: 0, model: createAgentRunViewModel() };
  return {
    read: () => state,
    receive(input: unknown) {
      const next = acceptFrame(state, input);
      if (next === state) return false;
      state = next;
      return true;
    },
  };
}

export function acceptNativeReceipt(input: unknown, observer: RunObserver) {
  if (!input || typeof input !== 'object' || !('channel' in input && 'receipt' in input)) return;
  if (input.channel === 'kit.agent-run-event') observer(input.receipt);
}

export async function observeRunStream(response: Response, observer: RunObserver, signal?: AbortSignal) {
  for await (const bytes of readSseResponse(response, signal)) {
    let frame: unknown;
    try {
      frame = JSON.parse(bytes);
    } catch {
      continue;
    }
    observer(frame);
  }
}

export function runFrames(runId: string, events: readonly unknown[]): RunEventFrame[] {
  return events.map((event, index) => ({ runId, sequence: index + 1, event }));
}
