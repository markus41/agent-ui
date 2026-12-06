import { describe, it, expect } from 'vitest';
import { DeckBuilderEntry } from './deck-builder.js';
import { deckSchema, validDeck, SAMPLE_DECK } from './deck-model.js';

describe('DeckBuilder', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(DeckBuilderEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(DeckBuilderEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('opts out of personalization explicitly', () => {
    expect(DeckBuilderEntry.personalization).toBeNull();
  });

  it('accepts an ordered list of slides mirroring GeneratedSection(Heading, Lines)', () => {
    const deck = deckSchema.parse({
      title: 'Board update',
      slides: [
        { heading: 'Decision', lines: ['Approve the plan'] },
        { heading: 'Risks', lines: ['Timeline is tight', 'Budget needs sign-off'] },
      ],
    });
    expect(deck.slides).toHaveLength(2);
    expect(deck.slides[0]).toEqual({ heading: 'Decision', lines: ['Approve the plan'] });
  });

  it('rejects a deck with no slides', () => {
    expect(validDeck({ title: 'Empty', slides: [] })).toBeUndefined();
  });

  it('rejects a blank title', () => {
    expect(validDeck({ title: '   ', slides: [{ heading: 'A', lines: [] }] })).toBeUndefined();
  });

  it('ships a valid sample deck for the catalog preview', () => {
    expect(validDeck(SAMPLE_DECK)).toBeDefined();
  });
});

import './deck-builder.js';
import { describeExpandContract, type ExpandableElement } from '../../expandable.test-helper.js';

describeExpandContract({
  eventName: 'aui-deck-builder-expand-requested',
  name: 'DeckBuilder',
  surfaceName: 'Quarterly business review',
  mount: async (props) => {
    const el = document.createElement('aui-deck-builder') as ExpandableElement & { deck: unknown };
    el.deck = SAMPLE_DECK;
    Object.assign(el, { state: 'ready', ...props });
    document.body.append(el);
    await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    return el;
  },
});
