import { render } from 'lit';
import { CATALOG_ID } from '@ahling_dev/agent-ui-core';
import {
  ToolCallCardEntry,
  type ToolCallCard,
  type ToolPhase,
} from '@ahling_dev/agent-ui-core/components/tool-call-card';
import { createAgentRunStore, type AgentToolCallView } from '@ahling_dev/agent-ui-ag-ui';
import {
  createA2UIRuntime,
  toA2UICatalog,
  type A2UIActionEnvelope,
} from '@ahling_dev/agent-ui-a2ui';
import {
  MCP_APPS_PROTOCOL_VERSION,
  McpAppBridge,
  type JsonObject,
  type MessageEventLike,
} from '@ahling_dev/agent-ui-mcp-apps';
import { toTokenOverrides } from '@ahling_dev/agent-ui-tokens';

type ProtocolPath = 'direct' | 'ag-ui' | 'a2ui' | 'mcp-apps';
type ToolAction = { readonly action: 'approve' | 'decline'; readonly toolName: string };

type AcceptanceState = {
  ready: boolean;
  errors: string[];
  browserActions: Partial<Record<ProtocolPath, ToolAction[]>>;
  routedActions: Partial<Record<ProtocolPath, ToolAction[]>>;
  hostRequests: unknown[];
  agUi: {
    eventCount: number;
    rejectedEventCount: number;
    validationIssueCount: number;
  };
  a2ui: {
    revision: number;
    errorCount: number;
  };
  mcpApps: {
    state: string;
    theme?: string;
    locale?: string;
    displayMode?: string;
  };
  personalization: {
    accepted: boolean;
    rejectedUnsafe: boolean;
  };
};

declare global {
  interface Window {
    __PROTOCOL_ACCEPTANCE__: AcceptanceState;
  }
}

const SCENARIO = {
  threadId: 'thread-content-safe-acceptance',
  runId: 'run-content-safe-acceptance',
  toolCallId: 'call-release-notes',
  toolName: 'generate_release_notes',
  summary: 'Generate content-safe release notes for the reviewed changes.',
  input: { changeSet: 'reviewed-change-set', includeCustomerData: false },
} as const;

const PREFERENCES = {
  defaultExpanded: true,
  showPayloads: false,
} as const;

const state: AcceptanceState = {
  ready: false,
  errors: [],
  browserActions: {},
  routedActions: {},
  hostRequests: [],
  agUi: { eventCount: 0, rejectedEventCount: 0, validationIssueCount: 0 },
  a2ui: { revision: 0, errorCount: 0 },
  mcpApps: { state: 'idle' },
  personalization: {
    accepted: ToolCallCardEntry.personalization?.safeParse(PREFERENCES).success === true,
    rejectedUnsafe:
      ToolCallCardEntry.personalization?.safeParse({
        defaultExpanded: true,
        showPayloads: 'always',
      }).success === false,
  },
};

window.__PROTOCOL_ACCEPTANCE__ = state;

function actionDetail(value: unknown): ToolAction | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const action = Reflect.get(value, 'action');
  const toolName = Reflect.get(value, 'toolName');
  if ((action !== 'approve' && action !== 'decline') || typeof toolName !== 'string') {
    return undefined;
  }
  return { action, toolName };
}

function recordAction(
  collection: AcceptanceState['browserActions'] | AcceptanceState['routedActions'],
  path: ProtocolPath,
  value: unknown,
): void {
  const detail = actionDetail(value);
  if (detail === undefined) {
    state.errors.push(`${path} emitted an invalid tool action`);
    return;
  }
  const actions = collection[path] ?? [];
  collection[path] = [...actions, detail];
  if (collection === state.browserActions) {
    const receipt = document.querySelector<HTMLOutputElement>(
      `[data-path="${path}"] [data-event-receipt]`,
    );
    if (receipt !== null) receipt.value = `${detail.action} · ${detail.toolName}`;
  }
}

function createLane(path: ProtocolPath, label: string): HTMLElement {
  const lane = document.createElement('section');
  lane.dataset.path = path;
  lane.dataset.theme = 'dark';
  lane.setAttribute('role', 'group');
  lane.setAttribute('aria-label', 'Pending tool approval');
  lane.innerHTML =
    `<h2>${label}</h2><div data-mount></div>` +
    '<output data-event-receipt aria-live="polite">No decision recorded</output>';
  lane.addEventListener('aui-tool-action', (event) => {
    recordAction(state.browserActions, path, (event as CustomEvent).detail);
  });
  for (const [name, value] of Object.entries(
    toTokenOverrides({ density: 'compact', textScale: 1.1, motion: 'reduced' }),
  )) {
    lane.style.setProperty(name, value);
  }
  document.querySelector('#app')?.append(lane);
  return lane;
}

function mountPoint(lane: HTMLElement): HTMLElement {
  const point = lane.querySelector<HTMLElement>('[data-mount]');
  if (point === null) throw new Error('acceptance lane is missing its mount point');
  return point;
}

function commonProps(input: unknown): Pick<
  ToolCallCard,
  'toolName' | 'phase' | 'summary' | 'input' | 'state'
> {
  return {
    toolName: SCENARIO.toolName,
    phase: 'awaiting-approval',
    summary: SCENARIO.summary,
    input,
    state: 'ready',
  };
}

function applyPreferences(element: ToolCallCard): void {
  const parsed = ToolCallCardEntry.personalization?.safeParse(PREFERENCES);
  if (parsed?.success !== true) throw new Error('tool-call personalization was rejected');
  element.defaultExpanded = parsed.data.defaultExpanded;
  element.showPayloads = parsed.data.showPayloads;
}

async function settleCard(lane: HTMLElement): Promise<ToolCallCard> {
  await Promise.resolve();
  const card = lane.querySelector<ToolCallCard>('aui-tool-call-card');
  if (card === null) throw new Error(`${lane.dataset.path ?? 'unknown'} rendered no tool card`);
  applyPreferences(card);
  await card.updateComplete;
  return card;
}

async function mountDirect(): Promise<void> {
  const lane = createLane('direct', 'Controlled Lit');
  const card = document.createElement('aui-tool-call-card') as ToolCallCard;
  Object.assign(card, commonProps(SCENARIO.input));
  mountPoint(lane).append(card);
  await settleCard(lane);
}

function mapAgUiPhase(status: AgentToolCallView['status']): ToolPhase {
  switch (status) {
    case 'streaming':
      return 'running';
    case 'waiting':
      return 'awaiting-approval';
    case 'completed':
      return 'succeeded';
    case 'error':
      return 'failed';
  }
  throw new Error(`unsupported AG-UI tool status: ${String(status)}`);
}

async function mountAgUi(): Promise<void> {
  const store = createAgentRunStore();
  store.dispatchMany([
    {
      type: 'RUN_STARTED',
      threadId: SCENARIO.threadId,
      runId: SCENARIO.runId,
      input: {
        threadId: SCENARIO.threadId,
        runId: SCENARIO.runId,
        state: {
          presentation: {
            [SCENARIO.toolCallId]: { summary: SCENARIO.summary },
          },
        },
        messages: [],
        tools: [],
        context: [],
      },
    },
    {
      type: 'TOOL_CALL_START',
      toolCallId: SCENARIO.toolCallId,
      toolCallName: SCENARIO.toolName,
    },
    {
      type: 'TOOL_CALL_ARGS',
      toolCallId: SCENARIO.toolCallId,
      delta: JSON.stringify(SCENARIO.input),
    },
    { type: 'TOOL_CALL_END', toolCallId: SCENARIO.toolCallId },
  ]);
  const snapshot = store.getSnapshot();
  state.agUi = {
    eventCount: snapshot.eventCount,
    rejectedEventCount: snapshot.rejectedEventCount,
    validationIssueCount: snapshot.validationIssues.length,
  };
  const tool = snapshot.toolCalls.find((candidate) => candidate.id === SCENARIO.toolCallId);
  if (tool === undefined) throw new Error('AG-UI did not retain the expected tool call');
  const presentation = snapshot.state as {
    readonly presentation?: Readonly<Record<string, { readonly summary?: string }>>;
  };
  const lane = createLane('ag-ui', 'AG-UI derived');
  const card = document.createElement('aui-tool-call-card') as ToolCallCard;
  Object.assign(card, {
    toolName: tool.name,
    phase: mapAgUiPhase(tool.status),
    summary: presentation.presentation?.[tool.id]?.summary ?? '',
    input: tool.arguments,
    state: 'ready',
  } satisfies Partial<ToolCallCard>);
  mountPoint(lane).append(card);
  await settleCard(lane);
}

type DeclarativeSurface = {
  readonly lane: HTMLElement;
  readonly runtime: ReturnType<typeof createA2UIRuntime>;
};

async function mountDeclarative(
  path: 'a2ui' | 'mcp-apps',
  label: string,
  onAction: (envelope: A2UIActionEnvelope) => unknown | Promise<unknown>,
): Promise<DeclarativeSurface> {
  const lane = createLane(path, label);
  lane.dataset.host = path;
  if (path === 'a2ui') lane.style.setProperty('--a2ui-spacing-m', '18px');
  const runtime = createA2UIRuntime({
    catalog: toA2UICatalog([ToolCallCardEntry]),
    actions: { 'tool-decision': onAction },
    now: () => new Date('2026-08-24T00:00:00.000Z'),
  });
  const results = runtime.applyAll([
    {
      version: 'v0.9',
      createSurface: {
        surfaceId: path,
        catalogId: CATALOG_ID,
        theme: { density: 'compact' },
      },
    },
    {
      version: 'v0.9',
      updateDataModel: {
        surfaceId: path,
        path: '/tool',
        value: {
          id: SCENARIO.toolCallId,
          name: SCENARIO.toolName,
          summary: SCENARIO.summary,
          input: SCENARIO.input,
        },
      },
    },
    {
      version: 'v0.9',
      updateComponents: {
        surfaceId: path,
        components: [
          {
            id: 'root',
            component: 'ToolCallCard',
            toolName: { path: '/tool/name' },
            phase: 'awaiting-approval',
            summary: { path: '/tool/summary' },
            input: { path: '/tool/input' },
            state: 'ready',
            accessibility: {
              label: 'Pending tool approval',
              description: 'Review the content-safe operation before it runs.',
              hidden: false,
              live: 'polite',
            },
            action: {
              event: {
                name: 'tool-decision',
                context: { toolCallId: { path: '/tool/id' } },
              },
            },
          },
        ],
      },
    },
  ]);
  const failed = results.flatMap((result) => (result.ok ? [] : result.errors));
  if (failed.length > 0) {
    throw new Error(`A2UI rejected ${path}: ${failed.map((error) => error.message).join('; ')}`);
  }
  const output = runtime.renderSurface(path);
  if (output === undefined) throw new Error(`A2UI rendered no ${path} surface`);
  render(output as Parameters<typeof render>[0], mountPoint(lane));
  await settleCard(lane);
  return { lane, runtime };
}

type HostMessageListener = (event: MessageEventLike) => void;

class LocalMcpHost {
  readonly requests: unknown[] = [];
  readonly #listeners = new Set<HostMessageListener>();

  addEventListener(_type: 'message', listener: HostMessageListener): void {
    this.#listeners.add(listener);
  }

  removeEventListener(_type: 'message', listener: HostMessageListener): void {
    this.#listeners.delete(listener);
  }

  postMessage(message: unknown, _targetOrigin: string): void {
    this.requests.push(message);
    if (typeof message !== 'object' || message === null) return;
    const id = Reflect.get(message, 'id');
    const method = Reflect.get(message, 'method');
    if ((typeof id !== 'number' && typeof id !== 'string') || typeof method !== 'string') return;
    const result =
      method === 'ui/initialize'
        ? {
            protocolVersion: MCP_APPS_PROTOCOL_VERSION,
            hostInfo: { name: 'acceptance-host', version: '1.0.0' },
            hostCapabilities: {
              updateModelContext: { structuredContent: {} },
            },
            hostContext: {
              theme: 'dark',
              styles: {
                variables: {
                  '--color-background-primary': '#101820',
                  '--color-background-secondary': '#172431',
                  '--color-text-primary': '#f7f9fc',
                  '--color-text-secondary': '#c5d0da',
                  '--color-border-primary': '#425466',
                },
              },
              displayMode: 'inline',
              availableDisplayModes: ['inline', 'fullscreen'],
              locale: 'en-US',
              platform: 'desktop',
              safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
            },
          }
        : {};
    queueMicrotask(() => {
      this.#deliver({ jsonrpc: '2.0', id, result });
    });
  }

  #deliver(data: unknown): void {
    for (const listener of this.#listeners) {
      listener({ data, source: this, origin: 'https://host.example' });
    }
  }
}

async function mountMcpApps(): Promise<void> {
  const host = new LocalMcpHost();
  const bridge = new McpAppBridge({
    target: host,
    source: host,
    expectedSource: host,
    allowedOrigins: ['https://host.example'],
    targetOrigin: 'https://host.example',
    appInfo: { name: 'cross-protocol-acceptance', version: '1.0.0' },
    appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
  });
  const initialized = await bridge.connect();
  const surface = await mountDeclarative('mcp-apps', 'MCP Apps embedded', async (envelope) => {
    const detail = envelope.action.context['event'];
    recordAction(state.routedActions, 'mcp-apps', detail);
    await bridge.updateModelContext({
      structuredContent: {
        event: 'tool-decision',
        detail: detail as JsonObject,
      },
    });
  });
  const hostContext = bridge.hostContext;
  surface.lane.dataset.theme = hostContext?.theme ?? 'dark';
  surface.lane.lang = hostContext?.locale ?? 'en';
  if (hostContext?.styles?.variables !== undefined) {
    for (const [name, value] of Object.entries(hostContext.styles.variables)) {
      surface.lane.style.setProperty(name, value);
    }
  }
  state.hostRequests = host.requests;
  state.mcpApps = {
    state: bridge.state,
    ...(initialized.hostContext?.theme === undefined
      ? {}
      : { theme: initialized.hostContext.theme }),
    ...(initialized.hostContext?.locale === undefined
      ? {}
      : { locale: initialized.hostContext.locale }),
    ...(initialized.hostContext?.displayMode === undefined
      ? {}
      : { displayMode: initialized.hostContext.displayMode }),
  };
}

async function main(): Promise<void> {
  if (!state.personalization.accepted || !state.personalization.rejectedUnsafe) {
    throw new Error('personalization schema boundary is not enforced');
  }
  await mountDirect();
  await mountAgUi();
  const a2ui = await mountDeclarative('a2ui', 'A2UI declarative', (envelope) => {
    recordAction(state.routedActions, 'a2ui', envelope.action.context['event']);
  });
  state.a2ui = {
    revision: a2ui.runtime.getSnapshot().revision,
    errorCount: a2ui.runtime.getErrors().length,
  };
  await mountMcpApps();
  state.ready = true;
  document.body.dataset.ready = 'true';
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  state.errors.push(message);
  document.body.dataset.error = message;
  throw error;
});
