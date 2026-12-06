import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { RadioGroupEntry, type RadioOption, type RadioOptionVisual } from './radio-group.js';

type Props = z.infer<typeof RadioGroupEntry.props>;

describe('RadioGroup json prop types', () => {
  it('accepts a literal shaped like RadioOption where options is expected', () => {
    const option: RadioOption = { value: 'weekly', label: 'Weekly', description: 'Every Monday', disabled: false };
    expectTypeOf(option).toMatchTypeOf<Props['options'][number]>();

    // @ts-expect-error -- an option needs a string value, not a number.
    const badOption: RadioOption = { value: 7, label: 'Weekly' };
    void badOption;
  });

  it('types bounded swatch and text samples without accepting CSS strings', () => {
    const swatch: RadioOptionVisual = { kind: 'swatch', colors: [{ red: 13, green: 111, blue: 106 }] };
    const text: RadioOptionVisual = { kind: 'text', text: 'Aa', scale: 'lg', font: 'serif' };
    expectTypeOf(swatch).toMatchTypeOf<NonNullable<RadioOption['visual']>>();
    expectTypeOf(text).toMatchTypeOf<NonNullable<RadioOption['visual']>>();

    // @ts-expect-error -- raw style strings are not a visual sample contract.
    const unsafe: RadioOptionVisual = { kind: 'text', text: 'Aa', style: 'font-size:999px' };
    void unsafe;
  });
});
