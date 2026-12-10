/**
 * The scrubber's engine: the answer to audit C item 5.
 *
 * The finding: the docs site's playground "fully unmounts and remounts the whole
 * example subtree on every control change (`stage.replaceChildren()`)", and that
 * "will not scale to the roadmap's latency/failure-simulation or AG-UI
 * replay-scrubbing without an incremental-update path".
 *
 * This is that path, and it is not something the dojo invented — it is
 * `bindAgentRun` (`packages/ag-ui/src/projections.ts:812`), production code,
 * used the way production uses it. Elements are created once. A step DISPATCHES
 * into the store; the store notifies; each binding re-projects and assigns only
 * the props whose values actually changed ("A property is assigned only when its
 * projected value differs from the last one assigned, so an unchanged prop never
 * triggers a re-render"). Nothing is unmounted, at any step, in either
 * direction.
 *
 * ### Scrubbing backwards
 *
 * The reducer is append-only: there is no inverse event. The naive answer —
 * reset and re-dispatch from zero — is O(n) per back-step and, worse, would make
 * the surfaces flash through every intermediate state on the way. So this class
 * keeps the SNAPSHOT LADDER: dispatching step n returns snapshot n, which is
 * kept. Seeking anywhere already visited is `store.reset(snapshots[n])`, which
 * is O(1), notifies subscribers exactly once (`store.ts:192`), and therefore
 * moves every bound element straight to its target props with no intermediate
 * render and no unmount. Forward past the frontier is a real `dispatch` — the
 * production path — and extends the ladder by one.
 *
 * ### Injection branches off the recording
 *
 * A malformed frame or a transport failure is dispatched into the live store but
 * NOT written into the ladder: it did not happen in the recording. The session
 * reports itself as `divergedFromRecording` until the next seek, so the surface
 * can say so rather than quietly presenting an injected state as a replayed one.
 */
import {
  createAgentRunStore,
  createAgentRunViewModel,
  type AgentRunStore,
  type AgentRunViewModel,
} from '@ahling_dev/agent-ui-ag-ui';
import { SIMULATED_TRANSPORT_FAILURE, malformedAgUiFrame } from './simulation.js';

export type ReplaySession = {
  readonly store: AgentRunStore;
  /** How many recorded events have been applied. */
  readonly index: () => number;
  readonly length: () => number;
  /** True once an injected event put the store ahead of the recording. */
  readonly divergedFromRecording: () => boolean;
  readonly seek: (target: number) => void;
  readonly stepForward: () => boolean;
  readonly stepBack: () => boolean;
  readonly load: (events: readonly unknown[]) => void;
  readonly injectMalformedFrame: () => void;
  readonly injectTransportFailure: () => void;
  /**
   * Dispatches an event this page produced rather than one the recording holds
   * — a host's approval decision, say. Real, and marked as off-recording for the
   * same reason an injected fault is: the next seek discards it, and a surface
   * that did not say so would be presenting a decision as something that was
   * replayed.
   */
  readonly dispatchOutOfBand: (event: unknown) => void;
  /** Re-notifies subscribers with the current snapshot, so bindings re-project. */
  readonly reproject: () => void;
  readonly snapshot: () => AgentRunViewModel;
};

export function createReplaySession(events: readonly unknown[] = []): ReplaySession {
  const store = createAgentRunStore();
  let recorded: readonly unknown[] = events;
  let ladder: AgentRunViewModel[] = [store.getSnapshot()];
  let index = 0;
  let diverged = false;

  const rebase = (): void => {
    diverged = false;
    // `ladder[index]` always exists: `index` never exceeds `ladder.length - 1`.
    store.reset(ladder[index] ?? createAgentRunViewModel());
  };

  const stepForward = (): boolean => {
    if (index >= recorded.length) return false;
    if (diverged) rebase();
    const next = index + 1;
    if (next < ladder.length) {
      index = next;
      store.reset(ladder[index]!);
      return true;
    }
    // The frontier: a real dispatch through the real store, which is the whole
    // point of replaying rather than simulating.
    ladder.push(store.dispatch(recorded[index]));
    index = next;
    return true;
  };

  return {
    store,
    index: () => index,
    length: () => recorded.length,
    divergedFromRecording: () => diverged,
    snapshot: () => store.getSnapshot(),
    load(next) {
      recorded = next;
      ladder = [createAgentRunViewModel()];
      index = 0;
      diverged = false;
      store.reset(ladder[0]!);
    },
    seek(target) {
      const clamped = Math.max(0, Math.min(recorded.length, Math.trunc(target)));
      if (clamped < index || diverged) {
        index = Math.min(clamped, ladder.length - 1);
        rebase();
      }
      while (index < clamped && stepForward()) {
        // stepForward extends or replays the ladder one entry at a time.
      }
    },
    stepForward,
    stepBack() {
      if (diverged) {
        rebase();
        return true;
      }
      if (index === 0) return false;
      index -= 1;
      store.reset(ladder[index]!);
      return true;
    },
    dispatchOutOfBand(event) {
      diverged = true;
      store.dispatch(event);
    },
    injectMalformedFrame() {
      diverged = true;
      store.dispatchJson(malformedAgUiFrame());
    },
    injectTransportFailure() {
      diverged = true;
      store.failTransport(SIMULATED_TRANSPORT_FAILURE.message, SIMULATED_TRANSPORT_FAILURE.code);
    },
    reproject() {
      // Same snapshot, one notification: every binding re-runs its projection
      // and assigns only what the new stage or hold actually changed.
      store.reset(store.getSnapshot());
    },
  };
}
