import { initialDraft, planAssembly, type Draft } from './plan.ts';

export type Decision = 'Approved' | 'Needs decision' | 'Draft';
export type StepPhase = 'completed' | 'blocked' | 'pending';
export type RunStep = {
  id: string;
  label: string;
  phase: StepPhase;
  duration: string;
  input: string;
  output: string;
  check: string;
  points: number;
  possible: number;
  log: string;
  attachment?: string;
};
export type SavedRun = {
  id: string;
  target: string;
  decision: Decision;
  updated: string;
  plan: ReturnType<typeof planAssembly>;
  steps: readonly RunStep[];
};

function savedRun(id: string, target: string, decision: Decision, updated: string, draft: Draft): SavedRun {
  const plan = planAssembly(draft);
  const approved = decision === 'Approved';
  const blocker = plan.blockers[0];
  const channel = draft.destination || 'No channel selected';
  return {
    id, target, decision, updated, plan,
    steps: [
      {
        id: 'compose', label: 'Compose services', phase: 'completed', duration: '0.4 s',
        input: draft.title, output: plan.direct.join(', '), check: 'Selected services resolved.', points: 25, possible: 25,
        log: '0:00.400  Resolved ' + plan.direct.length + ' selected services for ' + target + '.',
      },
      {
        id: 'dependencies', label: 'Resolve dependencies', phase: 'completed', duration: '1.2 s',
        input: plan.direct.join(', '), output: plan.required.join(', '), check: 'Required services are included.', points: 30, possible: 30,
        log: '0:01.600  Resolved ' + plan.dependencies.length + ' dependency edges.',
        attachment: 'dependency-plan.json',
      },
      {
        id: 'validate', label: 'Validate delivery', phase: blocker ? 'blocked' : 'completed', duration: '0.3 s',
        input: draft.delivery === 'alerts' ? channel : 'Review queue',
        output: blocker ? 'No delivery plan produced' : 'Delivery requirements satisfied.',
        check: blocker || 'Delivery can be reviewed.', points: blocker ? 0 : 25, possible: 25,
        log: blocker ? '0:01.900  Validation blocked: ' + blocker : '0:01.900  Delivery validation passed.',
      },
      {
        id: 'approve', label: 'Record approval', phase: approved ? 'completed' : 'pending', duration: approved ? '2.1 s' : '—',
        input: 'Composition plan and validation result', output: approved ? 'Approval receipt' : 'Awaiting a reviewer',
        check: approved ? 'Sample coordinator approved the plan.' : 'Approval has not been recorded.',
        points: approved ? 20 : 0, possible: 20,
        log: approved ? '0:04.000  Recorded plan approval. No files or services started.' : 'Waiting for a sample decision.',
        ...(approved ? { attachment: 'approval-receipt.json' } : {}),
      },
    ],
  };
}

export const savedRuns = [
  savedRun('harbor-run', 'Harbor sandbox', 'Approved', 'Dec 9, 09:40 UTC', initialDraft),
  savedRun('night-watch-run', 'Night watch', 'Needs decision', 'Dec 9, 09:24 UTC',
    { title: 'Night watch alerts', delivery: 'alerts', destination: '' }),
  savedRun('receiving-run', 'Receiving sandbox', 'Draft', 'Dec 8, 18:02 UTC',
    { title: 'Receiving queue', delivery: 'queue', destination: '' }),
];

export const decisionFilters = ['All runs', 'Needs decision', 'Approved', 'Draft'] as const;
export type RunFilter = typeof decisionFilters[number];
export const trustScore = (run: SavedRun) => run.steps.reduce((total, step) => total + step.points, 0);
export const currentStep = (run: SavedRun) => run.steps.find(step => step.phase !== 'completed') ?? run.steps.at(-1)!;

export function runAttachment(run: SavedRun, step: RunStep) {
  if (step.id === 'dependencies') return run.plan.dependencies;
  return { run: run.id, decision: run.decision, execution: 'not-run', workspace: run.plan.draft.title };
}
