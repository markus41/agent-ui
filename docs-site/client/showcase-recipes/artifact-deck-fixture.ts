import { DeckBuilderEntry, type DeckDraft } from '../../../packages/core/dist/components/deck-builder/deck-builder.js';
import { handoffSlides } from '../../../examples/mcp-workspace/render-review-views.mjs';

export type HandoffSlide = { id: string; heading: string; lines: string[]; notes: string };
export const initialSlides: readonly HandoffSlide[] = handoffSlides;

export function toDeck(slides: readonly HandoffSlide[]): DeckDraft {
  return DeckBuilderEntry.props.parse({
    state: 'ready', deck: {
      title: 'West Dock shift handoff',
      slides: slides.map(({ heading, lines }) => ({ heading, lines })),
    },
  }).deck;
}

export function moveSlide(slides: readonly HandoffSlide[], index: number, direction: -1 | 1): readonly HandoffSlide[] {
  const entry = slides[index];
  const next = index + direction;
  if (!entry || next < 0 || next >= slides.length) return slides;
  const remaining = slides.filter(slide => slide !== entry);
  return remaining.toSpliced(next, 0, entry);
}
