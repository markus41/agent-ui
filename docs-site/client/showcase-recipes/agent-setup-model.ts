import { setupEnvironmentCards, setupModelCards } from '../../../examples/mcp-workspace/agent-setup-views.mjs';

const environmentIds = ['local', 'review', 'field'] as const;
const modelIds = ['text', 'review'] as const;
export type Environment = (typeof environmentIds)[number];
export type RunModel = (typeof modelIds)[number];

type EnvironmentCard = Readonly<{ id: Environment; label: string; connection: 'Ready' | 'Unreachable'; details: string }>;
type ModelCard = Readonly<{ id: RunModel; label: string; provider: string; account: string; server: string; capability: string; machines: readonly Environment[] }>;
export const runEnvironments: readonly EnvironmentCard[] = setupEnvironmentCards;
export const runModels: readonly ModelCard[] = setupModelCards;

export const runPurposes = [
  { id: 'evidence', label: 'Evidence reviewer', workflow: 'Compare the accepted report and draft', output: 'Decision brief with source links' },
  { id: 'handoff', label: 'Handoff writer', workflow: 'Summarize the open shift tasks', output: 'Handoff note with owner and next action' },
] as const;

export type RunPurpose = (typeof runPurposes)[number]['id'];
export type RunSetup = Readonly<{ environment: Environment; model: RunModel; purpose: RunPurpose; instructions: string }>;

export function canRunOn(model: ModelCard, environment: Environment): boolean {
  return model.machines.includes(environment);
}

export function verifyEnvironment(setup: Pick<RunSetup, 'environment' | 'model'>) {
  const environment = runEnvironments.find(item => item.id === setup.environment);
  const model = runModels.find(item => item.id === setup.model);
  if (!environment || !model) return { kind: 'blocked', message: 'Choose an environment and a model.' } as const;
  if (environment.connection !== 'Ready') return { kind: 'blocked', message: environment.details } as const;
  if (!canRunOn(model, environment.id)) return { kind: 'blocked', message: 'Choose a model available on ' + environment.label + '.' } as const;
  return { kind: 'ready', environment, model } as const;
}

export function prepareRun(setup: RunSetup) {
  const availability = verifyEnvironment(setup);
  if (availability.kind === 'blocked') return availability;
  const purpose = runPurposes.find(item => item.id === setup.purpose);
  if (!purpose) return { kind: 'blocked', message: 'Choose a role.' } as const;
  const instructions = setup.instructions.trim();
  if (!instructions || instructions.length > 600) return { kind: 'blocked', message: 'Enter instructions between 1 and 600 characters.' } as const;
  return { ...availability, purpose, instructions };
}

function parseSavedSetup(value: unknown): RunSetup | undefined {
  if (!value || typeof value !== 'object') return;
  if (!('environment' in value && 'model' in value && 'purpose' in value && 'instructions' in value)) return;
  const environment = environmentIds.find(id => id === value.environment);
  const model = modelIds.find(id => id === value.model);
  const purpose = runPurposes.find(item => item.id === value.purpose);
  if (!environment || !model || !purpose || typeof value.instructions !== 'string') return;
  const setup = { environment, model, purpose: purpose.id, instructions: value.instructions };
  if (prepareRun(setup).kind === 'ready') return setup;
}

const storageKey = 'agent-kit-sample-run-setup-v1';

export function storeRunSetup(setup: RunSetup): boolean {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(setup));
    return true;
  } catch {
    return false;
  }
}

export function readRunSetup(): RunSetup | undefined {
  try {
    const value = sessionStorage.getItem(storageKey);
    if (value) return parseSavedSetup(JSON.parse(value));
  } catch {
    return undefined;
  }
}
