/**
 * Latency, failure and malformed-input simulation (audit C item 5).
 *
 * The six-state gallery on the docs site already proves every component HAS
 * these states; what was missing was a knob that holds a LIVE instance in one.
 * This module is that knob, and it deliberately offers two different things
 * rather than one, because they are not the same claim:
 *
 * - **Hold** is presentational. It overrides the `state` prop a projection
 *   computed, so a person can sit inside `loading` or `streaming` and look at
 *   it. It is an override and the surface says so — a held state that pretended
 *   to be a derived one would make the dojo lie about the very thing it exists
 *   to demonstrate.
 *
 * - **Inject** is real. `failTransport` drives the store to a genuine transport
 *   failure, which `toSurfaceState` turns into `offline` by its own rules; a
 *   malformed frame goes through `dispatchJson`, is refused by
 *   `safeParseAgUiEventJson`, and lands as a real validation issue on a real
 *   snapshot. Nothing is faked, and what appears is what a broken producer
 *   would actually produce.
 *
 * Latency is applied by delaying the DISPATCH, not by delaying the render: a
 * simulator that renders instantly and then waits is measuring nothing.
 */
import type { SurfaceState } from '@ahling_dev/agent-ui-core';

export const SIMULATION_HOLDS = ['none', 'loading', 'streaming', 'error', 'offline'] as const;
export type SimulationHold = (typeof SIMULATION_HOLDS)[number];

/** Millisecond delays the bar offers between dispatched steps. */
export const SIMULATION_DELAYS = [0, 120, 400, 1200, 3000] as const;

export type SimulationSettings = {
  readonly hold: SimulationHold;
  readonly delayMs: number;
};

export const DEFAULT_SIMULATION: SimulationSettings = Object.freeze({ hold: 'none', delayMs: 0 });

/** The state a surface renders: the held one when held, the projected one otherwise. */
export function heldState(projected: SurfaceState, hold: SimulationHold): SurfaceState {
  return hold === 'none' ? projected : hold;
}

/** Whether a hold is currently overriding what the projections computed. */
export function isHeld(settings: SimulationSettings): boolean {
  return settings.hold !== 'none';
}

/**
 * A malformed AG-UI frame.
 *
 * Deliberately well-formed JSON carrying a `type` no AG-UI schema accepts, so
 * it exercises the validation path rather than the JSON path — the failure a
 * real producer with a stale event vocabulary actually ships. The dojo hands
 * this to `dispatchJson`, which is the same entry point a transport uses.
 */
export function malformedAgUiFrame(): string {
  return JSON.stringify({ type: 'TOOL_CALL_LAUNCHED', toolCallId: '', delta: 42 });
}

/**
 * A malformed A2UI message: the right envelope, an unusable component name.
 *
 * `parseA2UIMessage` answers this one with
 * `/updateComponents/components/0/component: must be a valid component identifier`
 * — a real JSON pointer at the exact field, which is what the A2UI tab renders.
 * Chosen over the more obvious `component: 42`, which fails the message union
 * as a whole and collapses to `/: Invalid input`: both are honest refusals, but
 * only one of them shows a person where to look. A payload that failed to parse
 * as JSON would prove only that `JSON.parse` works.
 */
export function malformedA2UIMessage(): Record<string, unknown> {
  return {
    version: 'v1.0',
    updateComponents: {
      surfaceId: 'dojo-surface',
      components: [{ id: 'root', component: 'not a component name' }],
    },
  };
}

/** The transport failure `failTransport` records, so `offline` is reached honestly. */
export const SIMULATED_TRANSPORT_FAILURE = Object.freeze({
  message: 'The simulated transport was disconnected from the dojo control bar.',
  code: 'DOJO_SIMULATED_DISCONNECT',
});

/**
 * Waits `delayMs`, abortably.
 *
 * Resolves `false` when the wait was abandoned — a scrubber that is paused or
 * re-seeked mid-delay must not go on to dispatch the step it was waiting for.
 */
export function delay(delayMs: number, signal?: AbortSignal): Promise<boolean> {
  if (delayMs <= 0) return Promise.resolve(signal?.aborted !== true);
  return new Promise((resolve) => {
    if (signal?.aborted === true) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, delayMs);
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Reads simulation settings off untrusted input (a share link, an exported fixture). */
export function readSimulation(value: unknown): SimulationSettings {
  const raw = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const hold = raw['hold'];
  const delayMs = Number(raw['delayMs']);
  return {
    hold:
      typeof hold === 'string' && (SIMULATION_HOLDS as readonly string[]).includes(hold)
        ? (hold as SimulationHold)
        : 'none',
    delayMs: Number.isFinite(delayMs) && delayMs >= 0 ? Math.min(30_000, delayMs) : 0,
  };
}
