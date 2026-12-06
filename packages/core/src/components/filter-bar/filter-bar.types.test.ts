import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { FilterBarEntry, type FilterOption } from './filter-bar.js';

type Props = z.infer<typeof FilterBarEntry.props>;

describe('FilterBar json prop types', () => {
  it('accepts a literal shaped like FilterOption where options is expected', () => {
    const option: FilterOption = { id: 'open', label: 'Open', count: 3, tone: 'warning' };
    expectTypeOf(option).toMatchTypeOf<Props['options'][number]>();

    // @ts-expect-error -- tone must be one of the filter tones, not arbitrary text.
    const badOption: FilterOption = { id: 'open', label: 'Open', tone: 'purple' };
    void badOption;
  });
});
