import { Effect } from 'effect';

export function runSynthesis(signal: AbortSignal, report: (phase: 'working' | 'ready') => void) {
  const action = Effect.gen(function* () {
    yield* Effect.sleep('650 millis');
    report('working');
    yield* Effect.sleep('1250 millis');
    report('ready');
  });
  return Effect.runPromiseExit(action, { signal });
}
