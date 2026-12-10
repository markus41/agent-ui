import { CATALOG_ID, getCatalog } from '@ahling_dev/agent-ui-core';
import { nothing, render } from 'lit';
import { toA2UICatalog } from '../catalog.js';
import {
  createA2UIRuntime,
  type A2UICatalogRegistry,
  type A2UIApplyResult,
  type A2UIRuntime,
  type A2UIRuntimeError,
  type A2UISurfaceSnapshot,
} from '../runtime.js';
import type { A2UIActionEnvelope, A2UIProtocolVersion } from '../protocol.js';
import { inspectSurfaceMessage, type SurfaceMessageLimits } from './security.js';

export type SurfaceLimits = SurfaceMessageLimits & {
  readonly maxComponents: number;
  readonly maxTreeDepth: number;
  readonly maxRetainedValues: number;
  readonly maxRetainedStringBytes: number;
};

export type SurfaceOptions = {
  readonly surfaceId: string;
  readonly catalogId: string;
  readonly catalogs?: A2UICatalogRegistry;
  readonly acceptedVersions: readonly A2UIProtocolVersion[];
  readonly allowedActions: readonly string[];
  readonly limits: SurfaceLimits;
};

type SurfaceHost = {
  readonly runtime: A2UIRuntime;
  readonly surfaceId: string;
  readonly allowedActions: ReadonlySet<string>;
  readonly limits: SurfaceLimits;
};

export type SurfaceApplyResult = {
  readonly accepted: boolean;
  readonly revision: number;
  readonly renderable: boolean;
  readonly errors: readonly A2UIRuntimeError[];
};

const actionIdentifier = /^(?:_|\p{ID_Start})(?:_|\p{ID_Continue})*$/u;
const hosts = new WeakMap<HTMLElement, SurfaceHost>();

function requiredElement(value: unknown): HTMLElement {
  if (!(value instanceof HTMLElement)) {
    throw new TypeError('AgentUiKit expected an A2UI surface element reference.');
  }
  return value;
}

function requiredHost(element: unknown): SurfaceHost {
  const host = hosts.get(requiredElement(element));
  if (host === undefined) throw new Error('A2UI surface has not been initialized.');
  return host;
}

function compact(host: SurfaceHost, result: A2UIApplyResult, element: HTMLElement): SurfaceApplyResult {
  const snapshot = result.snapshot;
  const surface = snapshot.surfaces.find((candidate) => candidate.id === host.surfaceId);
  const errors: A2UIRuntimeError[] = [
    ...(!result.ok ? result.errors : []),
    ...(surface?.errors ?? []),
  ];
  const root = surface?.nodes.find((node) => node.id === 'root');
  if (surface !== undefined && root !== undefined && root.type !== 'SurfaceShell') {
    errors.push({
      code: 'INVALID_COMPONENT',
      path: '/components/root/component',
      message: 'Effect A2UI surfaces must use SurfaceShell as the root component',
      surfaceId: host.surfaceId,
      componentId: 'root',
    });
  }
  const uniqueErrors = [...new Map(
    errors.map((error) => [`${error.path}\u0000${error.code}\u0000${error.message}`, error]),
  ).values()].sort(
    (left, right) =>
      left.path.localeCompare(right.path) ||
      left.code.localeCompare(right.code) ||
      left.message.localeCompare(right.message),
  );
  const renderable = result.ok && surface !== undefined && root?.type === 'SurfaceShell' && uniqueErrors.length === 0;
  render(renderable ? host.runtime.renderSurface(host.surfaceId) : nothing, element);
  return {
    accepted: result.ok,
    revision: snapshot.revision,
    renderable,
    errors: uniqueErrors,
  };
}

export function createSurface(
  elementValue: unknown,
  options: SurfaceOptions,
  onAction: (action: A2UIActionEnvelope) => Promise<unknown>,
): void {
  const element = requiredElement(elementValue);
  if (hosts.has(element)) throw new Error('A2UI surface is already initialized.');
  if (options.catalogs === undefined && options.catalogId !== CATALOG_ID) {
    throw new Error('A2UI catalog ID is not supported.');
  }
  if (!options.surfaceId || options.surfaceId.length > 256) throw new Error('A2UI surface ID is invalid.');
  const allowedActions = new Set(options.allowedActions);
  if (
    allowedActions.size !== options.allowedActions.length ||
    [...allowedActions].some((name) => !actionIdentifier.test(name))
  ) {
    throw new Error('A2UI action allowlist contains an invalid or duplicate name.');
  }
  const actions = Object.create(null) as Record<string, (action: A2UIActionEnvelope) => Promise<unknown>>;
  for (const name of allowedActions) actions[name] = onAction;
  const runtime = createA2UIRuntime({
    catalogId: options.catalogId,
    ...(options.catalogs === undefined
      ? { catalog: toA2UICatalog(getCatalog()) }
      : { catalogs: options.catalogs }),
    acceptedVersions: options.acceptedVersions,
    actions,
    actionPolicy: (action) => action.action.surfaceId === options.surfaceId,
    maxSurfaces: 1,
    maxComponentsPerSurface: options.limits.maxComponents,
    maxTotalComponents: options.limits.maxComponents,
    maxTreeDepth: options.limits.maxTreeDepth,
    maxJsonDepth: options.limits.maxMessageDepth,
    maxJsonValues: options.limits.maxMessageValues,
    maxRetainedJsonValues: options.limits.maxRetainedValues,
    maxRetainedStringBytes: options.limits.maxRetainedStringBytes,
  });
  hosts.set(element, { runtime, surfaceId: options.surfaceId, allowedActions, limits: options.limits });
}

export function apply(elementValue: unknown, message: unknown): SurfaceApplyResult {
  const element = requiredElement(elementValue);
  const host = requiredHost(element);
  const problems = inspectSurfaceMessage(message, host.limits, host.allowedActions, host.surfaceId);
  if (problems.length > 0) {
    render(nothing, element);
    return {
      accepted: false,
      revision: host.runtime.getSnapshot().revision,
      renderable: false,
      errors: problems.map((problem) => ({
        code: 'INVALID_MESSAGE',
        path: problem.path || '/',
        message: problem.message,
      })),
    };
  }
  return compact(host, host.runtime.apply(message), element);
}

export function dispose(elementValue: unknown): void {
  const element = requiredElement(elementValue);
  render(nothing, element);
  hosts.delete(element);
}

export function surfaceSnapshot(element: HTMLElement): A2UISurfaceSnapshot | undefined {
  const host = requiredHost(element);
  return host.runtime.getSnapshot().surfaces.find(surface => surface.id === host.surfaceId);
}

export function surfaceRevision(element: HTMLElement): number {
  return requiredHost(element).runtime.getSnapshot().revision;
}
