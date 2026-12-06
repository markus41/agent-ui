export type Capture = {
  id: string;
  source: string;
  revision: string;
  frame: string;
  settings: string;
  width: number;
  height: number;
  file: string;
  capturedAt: string;
  freshness: 'Current fixture' | 'Archived fixture' | 'Stale fixture';
  caption: string;
};

export type Pair = {
  id: string;
  title: string;
  before: Capture;
  after: Capture | null;
  observation: string;
};

export type EvidenceReference = {
  pair: Pair;
  capture: Capture | null;
  region: string;
};

export type Eligibility = { kind: 'matched'; before: Capture; after: Capture } |
  { kind: 'unavailable'; reason: string };

export function comparisonEligibility({ before, after }: Pair): Eligibility {
  if (!after) return { kind: 'unavailable', reason: 'The after capture is missing.' };
  if (before.source !== after.source) return { kind: 'unavailable', reason: 'The capture sources differ.' };
  if (before.frame !== after.frame) return { kind: 'unavailable', reason: 'The captures show different frames.' };
  if (before.width !== after.width || before.height !== after.height) {
    return { kind: 'unavailable', reason: 'The capture dimensions differ.' };
  }
  if (before.settings !== after.settings) {
    return { kind: 'unavailable', reason: 'The capture settings differ.' };
  }
  return { kind: 'matched', before, after };
}

export function captureUrl(capture: Capture): string {
  return `./captures/${capture.file}`;
}
