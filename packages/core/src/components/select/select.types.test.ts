import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { SelectEntry, type SelectOption } from './select.js';

type Props = z.infer<typeof SelectEntry.props>;

describe('Select json prop types', () => {
  it('accepts a literal shaped like SelectOption where options is expected', () => {
    const option: SelectOption = { value: 'team-a', label: 'Team A', disabled: false };
    expectTypeOf(option).toMatchTypeOf<Props['options'][number]>();

    // @ts-expect-error -- an option needs a string label, not a number.
    const badOption: SelectOption = { value: 'team-a', label: 42 };
    void badOption;
  });
});
