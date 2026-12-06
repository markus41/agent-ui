import { reviewCollections } from '../../../examples/mcp-workspace/storyboard-views.mjs';
import imagePins from '../../evidence-review/storyboard-pins.json' with { type: 'json' };
import { pairs } from './fixtures.ts';
import type { Capture, Pair } from './evidence.ts';

type StoryStepSource = {
  id: string;
  title: string;
  note: string;
  clipping: string;
  decision: string;
  result: string;
  region: string;
  before?: string;
  after?: string;
};

type CollectionSource = {
  id: string;
  title: string;
  name: string;
  provenance: string;
  steps: readonly StoryStepSource[];
};

export type StoryStep = StoryStepSource & { pair: Pair };
export type ReviewCollection = Omit<CollectionSource, 'steps'> & { steps: readonly StoryStep[] };

const digests: Readonly<Record<string, string>> = imagePins.digests;

function prototypeCapture(collection: CollectionSource, step: StoryStepSource, side: 'before' | 'after'): Capture {
  const file = 'prototype-' + step.id + '-' + side + '.png';
  const digest = digests[file];
  const caption = step[side];
  if (!digest || !caption) throw new Error('Incomplete capture fixture ' + file);
  return {
    id: step.id + '/' + side,
    source: collection.name + ' prototype',
    revision: digest,
    frame: step.id,
    settings: 'Chromium · prototype render · light · DPR 1',
    width: imagePins.width,
    height: imagePins.height,
    file,
    capturedAt: imagePins.capturedAt,
    freshness: side === 'before' ? 'Archived fixture' : 'Current fixture',
    caption,
  };
}

function stepPair(collection: CollectionSource, step: StoryStepSource): Pair {
  if (collection.id !== 'browser') return {
    id: step.id, title: step.title, observation: step.note,
    before: prototypeCapture(collection, step, 'before'),
    after: prototypeCapture(collection, step, 'after'),
  };
  const pair = pairs.find(item => item.id === step.id);
  if (!pair) throw new Error('Missing browser comparison ' + step.id);
  return pair;
}

export const storyboardCollections: readonly ReviewCollection[] = reviewCollections.map((collection: CollectionSource) => ({
  ...collection,
  steps: collection.steps.map(step => ({ ...step, pair: stepPair(collection, step) })),
}));
