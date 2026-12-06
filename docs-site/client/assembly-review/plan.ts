export const services = {
  board: { label: 'Dispatch board', detail: 'Review incoming dock work.', file: 'src/dispatch-board.ts' },
  queue: { label: 'Review queue', detail: 'Hold updates for a coordinator.', file: 'src/review-queue.ts' },
  alerts: { label: 'Shift alerts', detail: 'Route changes to a sample channel.', file: 'src/shift-alerts.ts' },
  storage: { label: 'Dispatch storage', detail: 'Keep one copy of the board data.', file: 'src/dispatch-storage.ts' },
  audit: { label: 'Alert history', detail: 'Keep a trace of each alert.', file: 'src/alert-history.ts' },
} as const;

type ServiceId = keyof typeof services;
export type Delivery = 'queue' | 'alerts';

export interface Draft {
  readonly title: string;
  readonly delivery: Delivery;
  readonly destination: string;
}

export interface Plan {
  readonly draft: Draft;
  readonly direct: readonly ServiceId[];
  readonly required: readonly ServiceId[];
  readonly dependencies: readonly { readonly from: ServiceId; readonly to: ServiceId }[];
  readonly blockers: readonly string[];
  readonly files: readonly string[];
}

export interface Receipt {
  readonly decision: 'approved';
  readonly execution: 'not-run';
  readonly plan: Plan;
}

export const initialDraft: Draft = {
  title: 'Harbor dispatch board',
  delivery: 'queue',
  destination: '',
};

export function planAssembly(draft: Draft): Plan {
  const direct: readonly ServiceId[] = ['board', draft.delivery];
  const dependencies: Plan['dependencies'] = [
    { from: 'board', to: 'storage' },
    { from: draft.delivery, to: draft.delivery === 'queue' ? 'storage' : 'audit' },
  ];
  const required = [...new Set(dependencies.map(edge => edge.to))];
  const blockers = [];
  if (!draft.title.trim()) blockers.push('Name the workspace.');
  if (draft.delivery === 'alerts' && !draft.destination.trim()) {
    blockers.push('Choose a sample channel for Shift alerts.');
  }
  return {
    draft: { ...draft },
    direct,
    required,
    dependencies,
    blockers,
    files: [...direct, ...required].map(id => services[id].file),
  };
}

export function approveAssembly(plan: Plan): Receipt | undefined {
  if (plan.blockers.length) return;
  return { decision: 'approved', execution: 'not-run', plan };
}

export function filePreview(plan: Plan, path: string) {
  const id = [...plan.direct, ...plan.required].find(candidate => services[candidate].file === path);
  if (!id) return '';
  return JSON.stringify({
    workspace: plan.draft.title,
    service: id,
    dependencies: plan.dependencies.filter(edge => edge.from === id).map(edge => edge.to),
    ...(id === 'alerts' ? { sampleChannel: plan.draft.destination } : {}),
  }, null, 2);
}
