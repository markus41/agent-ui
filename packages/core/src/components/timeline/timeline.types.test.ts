import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { TimelineEntryDefinition, type TimelineEntry } from './timeline.js';

type Props = z.infer<typeof TimelineEntryDefinition.props>;

describe('Timeline json prop types', () => {
  it('accepts a literal shaped like TimelineEntry where entries is expected', () => {
    const entry: TimelineEntry = { id: 'e1', title: 'Deployed', at: '09:42', actor: 'Ada', tone: 'success' };
    expectTypeOf(entry).toMatchTypeOf<NonNullable<Props['entries']>[number]>();

    // @ts-expect-error -- tone must be one of the timeline tones.
    const badEntry: TimelineEntry = { id: 'e1', title: 'Deployed', at: '09:42', tone: 'loud' };
    void badEntry;
  });
});
