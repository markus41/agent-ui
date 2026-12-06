import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { TranscriptEntryDefinition, type TranscriptEntry } from './transcript.js';

type Props = z.infer<typeof TranscriptEntryDefinition.props>;

describe('Transcript json prop types', () => {
  it('accepts a literal shaped like TranscriptEntry where entries is expected', () => {
    const entry: TranscriptEntry = {
      id: 'turn-1',
      speaker: 'agent',
      content: 'Here is the summary.',
      at: '09:42',
      status: 'complete',
    };
    expectTypeOf(entry).toMatchTypeOf<Props['entries'][number]>();

    // @ts-expect-error -- speaker must be one of user, agent, or system.
    const badEntry: TranscriptEntry = { id: 'turn-1', speaker: 'narrator', content: 'x', at: '09:42' };
    void badEntry;
  });
});
