import { createAgentRunStore, type AgUiEvent } from '../../packages/ag-ui/dist/index.js';
import { characters } from '../lib/conversation-scenes.mts';
import { createLiveConversation, type ConversationMode, type TurnRequest } from './live-conversation.ts';
import { payloadPreferences, replyText, toolSummaries } from './conversation-transcript.ts';
import { sampleConversation } from './sample-conversation.ts';

type Run = {
  request: TurnRequest;
  mode: ConversationMode;
  sampleEntry?: string;
  reply: HTMLElement;
  onChange: () => void;
  onComponent: (name: string, signal: AbortSignal) => Promise<void>;
};
type Finish = 'completed' | 'interrupted' | 'cancelled' | 'error';

function runView(run: Run, preferences: ReturnType<typeof payloadPreferences>) {
  const text = replyText(run.reply, run.onChange);
  const tools = toolSummaries(run.reply, run.sampleEntry, run.onChange, preferences);
  const store = createAgentRunStore();
  const seen = new Map<string, number>();

  function accept(event: AgUiEvent) {
    const previous = store.getSnapshot();
    const next = store.dispatch(event);
    if (next.rejectedEventCount !== previous.rejectedEventCount) throw new Error('Invalid conversation event.');
    if (event.type === 'MESSAGES_SNAPSHOT') {
      for (const message of next.messages) seen.set(message.id, message.text.length);
    } else if (next.messages !== previous.messages) {
      for (const message of next.messages) {
        if (message.role !== 'assistant') continue;
        const length = seen.get(message.id) ?? 0;
        if (message.text.length > length) text(message.id, message.text.slice(length));
        seen.set(message.id, message.text.length);
      }
    }
    if (next.toolCalls !== previous.toolCalls || next.status !== previous.status) tools(next);
    return next.status;
  }

  function answer() {
    return store.getSnapshot().messages.filter(message => message.role === 'assistant').map(message => message.text).join('\n');
  }

  function cancel() {
    const { runId, threadId, status } = store.getSnapshot();
    if (status !== 'running' || !runId || !threadId) return;
    accept({ type: 'RUN_FINISHED', runId, threadId, outcome: { type: 'cancelled' } });
  }

  return { accept, answer, cancel };
}

function isFinish(status: ReturnType<ReturnType<typeof runView>['accept']>): status is Finish {
  return status !== 'idle' && status !== 'running';
}

function completionText(finish: Finish) {
  switch (finish) {
    case 'completed': return 'Reply complete.';
    case 'interrupted': return 'Reply paused by the host.';
    case 'cancelled': return 'Reply stopped.';
    case 'error': return 'Reply disconnected. Retry to start a new reply.';
  }
}

export function createRunner(status: HTMLElement, retry: HTMLButtonElement, setRunning: (running: boolean) => void) {
  const live = createLiveConversation();
  const preferences = payloadPreferences();
  let active: { controller: AbortController; stop: () => void };

  function finish(which: Finish, run: Run) {
    const phase = document.createElement('p');
    phase.className = 'conversation-turn-status';
    phase.textContent = completionText(which);
    run.reply.append(phase);
    run.onChange();
    status.textContent = phase.textContent;
    retry.hidden = which === 'completed';
    active = undefined;
    setRunning(false);
  }

  async function consume(run: Run, view: ReturnType<typeof runView>, signal: AbortSignal) {
    const { request } = run;
    const events = run.mode === 'live'
      ? live.ask(request, signal)
      : sampleConversation({ cast: request.cast, entry: run.sampleEntry, runId: request.runId }, signal);
    const mounts: Promise<void>[] = [];

    for await (const event of events) {
      signal.throwIfAborted();
      const state = view.accept(event);
      if (event.type === 'CUSTOM' && event.name === 'conversation.component' && typeof event.value === 'string' && state === 'running') {
        mounts.push(run.onComponent(event.value, signal));
      }
      if (!isFinish(state)) continue;
      await Promise.all(mounts);
      signal.throwIfAborted();
      if (state === 'completed' && run.mode === 'live') live.remember(request, view.answer());
      return state;
    }
    return 'error';
  }

  async function ask(run: Run) {
    if (active) return;
    const controller = new AbortController();
    const view = runView(run, preferences);
    active = { controller, stop: () => {
      controller.abort();
      try {
        view.cancel();
      } finally {
        finish('cancelled', run);
      }
    } };
    setRunning(true);
    retry.hidden = true;
    status.textContent = `${characters[run.request.cast].name} is replying…`;
    try {
      const outcome = await consume(run, view, controller.signal);
      if (active?.controller === controller) finish(outcome, run);
    } catch {
      if (active?.controller === controller) {
        controller.abort();
        finish('error', run);
      }
    }
  }

  return { ask, stop: () => active?.stop() };
}
