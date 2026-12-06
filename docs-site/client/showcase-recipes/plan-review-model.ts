import { planAlternatives, planGap, slotFacts } from '../../../examples/mcp-workspace/plan-review.mjs';

type Alternative = (typeof planAlternatives)[number];
type Slot = typeof planGap | Alternative;
type RevisionReason = 'Scheduled' | 'Dock closed' | 'Replanned' | 'Restored' | 'Undone';

export type Revision = Readonly<{
  number: number;
  slot: Slot;
  reason: RevisionReason;
  at: string;
  source?: number;
}>;

export type Proposal =
  | Readonly<{ kind: 'replan'; base: Revision; slot: Alternative }>
  | Readonly<{ kind: 'restore'; base: Revision; target: Revision }>;

export const initialRevisions: readonly [Revision, Revision] = [
  { number: 2, slot: planGap, reason: 'Dock closed', at: '2026-12-07T08:30:00Z' },
  { number: 1, slot: planAlternatives[0], reason: 'Scheduled', at: '2026-12-06T17:00:00Z' },
];

export function revisionLabel(revision: Revision) {
  return 'Revision ' + revision.number;
}

export function revisionDetail(revision: Revision) {
  return revision.reason + (revision.source === undefined ? '' : ' from revision ' + revision.source)
    + ' · ' + revision.slot.label;
}

export function proposedSlot(proposal: Proposal): Slot {
  return proposal.kind === 'restore' ? proposal.target.slot : proposal.slot;
}

export function comparison(from: Slot, to: Slot) {
  const baseline = slotFacts(from);
  return slotFacts(to).flatMap((fact, index) => {
    const previous = baseline[index];
    return previous?.value !== fact.value
      ? [{ key: fact.id, label: fact.term, before: previous?.value ?? 'Unavailable', after: fact.value }]
      : [];
  });
}

export function nextRevision(current: Revision, slot: Slot, reason: RevisionReason, source?: number): Revision {
  return { number: current.number + 1, slot, reason, source, at: new Date().toISOString() };
}
