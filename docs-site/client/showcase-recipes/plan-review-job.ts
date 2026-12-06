import { Effect } from 'effect';
import { planPhases } from '../../../examples/mcp-workspace/plan-review.mjs';

const checks = [950, 450, 450];

export function runPlanChecks(
  signal: AbortSignal, failAvailability: boolean, report: (checked: number) => void,
) {
  const action = Effect.gen(function* () {
    for (const [index, milliseconds] of checks.entries()) {
      yield* Effect.sleep(milliseconds);
      if (index === 0 && failAvailability) {
        return yield* Effect.fail('The sample dock feed did not respond. Try the same slot again.');
      }
      report(index + 1);
    }
    return planPhases.length;
  });
  return Effect.runPromiseExit(action, { signal });
}
