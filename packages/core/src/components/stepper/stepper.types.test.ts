import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { StepperEntry, type Step } from './stepper.js';

type Props = z.infer<typeof StepperEntry.props>;

describe('Stepper json prop types', () => {
  it('accepts a literal shaped like Step where steps is expected', () => {
    const step: Step = { id: 'details', label: 'Details', status: 'current' };
    expectTypeOf(step).toMatchTypeOf<Props['steps'][number]>();

    // @ts-expect-error -- status must be pending, current, or done.
    const badStep: Step = { id: 'details', label: 'Details', status: 'skipped' };
    void badStep;
  });
});
