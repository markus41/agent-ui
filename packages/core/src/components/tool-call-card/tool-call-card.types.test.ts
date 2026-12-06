import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { ToolCallCardEntry, type ToolCallCardPayload } from './tool-call-card.js';

type Props = z.infer<typeof ToolCallCardEntry.props>;

describe('ToolCallCard json prop types', () => {
  it('accepts any JSON-serializable value where input and output are expected', () => {
    const payload: ToolCallCardPayload = { query: 'northwind', limit: 10 };
    expectTypeOf(payload).toMatchTypeOf<Props['input']>();
    expectTypeOf(payload).toMatchTypeOf<Props['output']>();
    expectTypeOf<ToolCallCardPayload>().toEqualTypeOf<unknown>();
  });
});
