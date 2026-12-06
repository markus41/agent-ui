import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { InterruptPromptEntry, type InterruptChoice } from './interrupt-prompt.js';

type Props = z.infer<typeof InterruptPromptEntry.props>;

describe('InterruptPrompt json prop types', () => {
  it('accepts a literal shaped like InterruptChoice where choices is expected', () => {
    const choice: InterruptChoice = { id: 'approve', label: 'Approve', description: 'Send it now.' };
    expectTypeOf(choice).toMatchTypeOf<Props['choices'][number]>();

    // @ts-expect-error -- a choice needs a label.
    const badChoice: InterruptChoice = { id: 'approve' };
    void badChoice;
  });
});
