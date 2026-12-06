import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { FlowEntry, type FlowStep } from './flow.js';

type Props = z.infer<typeof FlowEntry.props>;

describe('Flow json prop types', () => {
  it('accepts a literal shaped like FlowStep where steps is expected', () => {
    const step: FlowStep = { id: 'connect', label: 'Connect', branch: 'For returning customers', status: 'completed' };
    expectTypeOf(step).toMatchTypeOf<Props['steps'][number]>();

    // @ts-expect-error -- status must be a known flow step status.
    const badStep: FlowStep = { id: 'connect', label: 'Connect', status: 'finished' };
    void badStep;
  });
});
