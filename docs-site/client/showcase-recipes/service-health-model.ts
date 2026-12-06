import type { TimelineEntry } from '../../../packages/core/dist/components/timeline/timeline.js';
import { serviceAccounts } from '../../../examples/mcp-workspace/service-health-fixture.mjs';

type Incident = Readonly<{
  failure: string; affected: string; usable: string; lastSuccess: string; recovery: string; events: readonly TimelineEntry[];
}>;
export type ServiceAccount = Readonly<{
  key: string; label: string; provider: string; lifecycle: 'Ready' | 'Degraded' | 'Cooling down';
  running: number; limit: number; trend: string; incident?: Incident;
}>;
export const accounts: readonly ServiceAccount[] = serviceAccounts;

export type Maintenance = Readonly<{ accountKey: string; affected: string; recovery: string }>;
export type RecoveryReceipt = Readonly<Maintenance & { at: string; available: string }>;

export function proposeMaintenance(account: ServiceAccount): Maintenance | undefined {
  if (account.lifecycle !== 'Degraded' || !account.incident) return;
  return { accountKey: account.key, affected: account.incident.affected, recovery: account.incident.recovery };
}

export function applyMaintenance(pool: readonly ServiceAccount[], request: Maintenance) {
  const account = pool.find(item => item.key === request.accountKey);
  const expected = account && proposeMaintenance(account);
  if (!account?.incident || !expected || expected.affected !== request.affected || expected.recovery !== request.recovery) return;
  const receipt: RecoveryReceipt = { ...expected, at: '18:02 UTC', available: account.incident.usable };
  const result: ServiceAccount = { ...account, lifecycle: 'Ready' };
  return { pool: pool.map(item => item.key === result.key ? result : item), receipt };
}
