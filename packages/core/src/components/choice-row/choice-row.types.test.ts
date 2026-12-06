import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { ChoiceRowEntry, type ChoiceRowOption } from './choice-row.js';

type Props = z.infer<typeof ChoiceRowEntry.props>;

describe('ChoiceRow json prop types', () => {
  it('accepts a literal shaped like ChoiceRowOption where options is expected', () => {
    const option: ChoiceRowOption = { value: 'yes', label: 'Yes', description: 'Go ahead.' };
    expectTypeOf(option).toMatchTypeOf<NonNullable<Props['options']>[number]>();

    // @ts-expect-error -- an option needs a string value, not a boolean.
    const badOption: ChoiceRowOption = { value: true, label: 'Yes' };
    void badOption;
  });
});
