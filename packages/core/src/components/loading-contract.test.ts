import { describe, expect, it } from 'vitest';
import { ProgressEntry } from './progress/progress.js';
import { SkeletonEntry } from './skeleton/skeleton.js';
import { SpinnerEntry } from './spinner/spinner.js';

const READY = { state: 'ready' } as const;

describe('loading indicator catalog schemas', () => {
  it('rejects blank accessible names before rendering a silent status or progressbar', () => {
    expect(SpinnerEntry.props.safeParse({ ...READY, label: '   ' }).success).toBe(false);
    expect(
      ProgressEntry.props.safeParse({ ...READY, label: '\t', value: 20, max: 100 }).success,
    ).toBe(false);
  });

  it('accepts only bounded finite skeleton line counts', () => {
    for (const lines of [0, 1.5, 13, Number.POSITIVE_INFINITY, Number.NaN]) {
      expect(SkeletonEntry.props.safeParse({ ...READY, lines, shape: 'text' }).success).toBe(false);
    }
    expect(SkeletonEntry.props.safeParse({ ...READY, lines: 12, shape: 'text' }).success).toBe(true);
  });

  it('rejects invalid determinate progress ranges but preserves null as indeterminate', () => {
    for (const max of [0, -1, Number.POSITIVE_INFINITY, Number.NaN]) {
      expect(
        ProgressEntry.props.safeParse({ ...READY, label: 'Copying files', value: 20, max }).success,
      ).toBe(false);
    }
    expect(
      ProgressEntry.props.safeParse({ ...READY, label: 'Copying files', value: Infinity, max: 100 })
        .success,
    ).toBe(false);
    expect(
      ProgressEntry.props.safeParse({ ...READY, label: 'Copying files', value: null, max: 100 })
        .success,
    ).toBe(true);
  });
});
