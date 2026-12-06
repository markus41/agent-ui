import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { ChartEntry, type ChartSeries } from './chart.js';

type Props = z.infer<typeof ChartEntry.props>;

describe('Chart json prop types', () => {
  it('accepts a literal shaped like ChartSeries where series is expected', () => {
    const series: ChartSeries = { name: 'Revenue', values: [1, 2, 3] };
    // Assignable to the element property's own inferred shape.
    const asProp: Props['series'][number] = { name: series.name, values: [...series.values] };
    expectTypeOf(asProp).toEqualTypeOf<Props['series'][number]>();

    // @ts-expect-error -- values must be an array of numbers, not strings.
    const badSeries: ChartSeries = { name: 'Revenue', values: ['1', '2'] };
    void badSeries;
  });
});
