export type RunOwner = Readonly<{ id: string; name: string; role: string }>;
export type RunLease = Readonly<{ revision: number; owner: RunOwner; expiresAt: number }>;
export type HandoffProposal = Readonly<{ expectedRevision: number; receiver: RunOwner }>;
export type HandoffReceipt = Readonly<{
  previousOwner: RunOwner;
  owner: RunOwner;
  revision: number;
  at: number;
}>;

const reservationMs = 30 * 60 * 1000;

export function proposeHandoff(lease: RunLease, receiver: RunOwner, now: number): HandoffProposal | undefined {
  if (now >= lease.expiresAt || receiver.id === lease.owner.id) return;
  return { expectedRevision: lease.revision, receiver };
}

export function acknowledgeHandoff(lease: RunLease, proposal: HandoffProposal, now: number) {
  if (proposal.expectedRevision !== lease.revision) return { kind: 'superseded', lease } as const;
  if (now >= lease.expiresAt) return { kind: 'expired', lease } as const;
  if (proposal.receiver.id === lease.owner.id) return { kind: 'already-owner', lease } as const;
  const next = { owner: proposal.receiver, revision: lease.revision + 1, expiresAt: now + reservationMs };
  const receipt: HandoffReceipt = {
    previousOwner: lease.owner,
    owner: next.owner,
    revision: next.revision,
    at: now,
  };
  return { kind: 'accepted', lease: next, receipt } as const;
}

export function reassignExpiredLease(lease: RunLease, receiver: RunOwner, now: number): RunLease {
  if (now < lease.expiresAt) return lease;
  return { owner: receiver, revision: lease.revision + 1, expiresAt: now + reservationMs };
}
