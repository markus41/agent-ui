import type { AgUiEvent } from './protocol.js';

/**
 * The pinned software development kit (SDK) still defines the five deprecated
 * `THINKING_` events and schedules their removal at its `1.0.0`. Carrying two
 * reducer paths until that pin lands doubles the surface every reasoning fix
 * has to be made on, so the boundary rewrites each deprecated event onto its
 * `REASONING_` equivalent before reduction. Both families stay accepted; only
 * one path is reduced.
 *
 * The rewrite is state-dependent — the deprecated events carry no identifiers
 * of their own — so it happens here, in front of the reducer, rather than in
 * the stateless normalization step in `protocol.ts`.
 */

/** The fixed phase identifier a deprecated thinking phase is folded onto. */
export const LEGACY_THINKING_PHASE_ID = 'legacy-thinking-phase';

/** The synthesized reasoning-message identifier for a deprecated thinking stream. */
export function legacyThinkingMessageId(runId: string | undefined): string {
  return `legacy-thinking:${runId ?? 'unknown'}`;
}

export type DeprecatedThinkingEventType =
  | 'THINKING_START'
  | 'THINKING_TEXT_MESSAGE_START'
  | 'THINKING_TEXT_MESSAGE_CONTENT'
  | 'THINKING_TEXT_MESSAGE_END'
  | 'THINKING_END';

export type DeprecatedThinkingEvent = Extract<AgUiEvent, { type: DeprecatedThinkingEventType }>;

/** Every event the reducer still switches on: the accepted vocabulary minus the deprecated family. */
export type ShimmedAgUiEvent = Exclude<AgUiEvent, DeprecatedThinkingEvent>;

export const DEPRECATED_THINKING_EVENT_TYPES: readonly DeprecatedThinkingEventType[] = [
  'THINKING_START',
  'THINKING_TEXT_MESSAGE_START',
  'THINKING_TEXT_MESSAGE_CONTENT',
  'THINKING_TEXT_MESSAGE_END',
  'THINKING_END',
];

export function isDeprecatedThinkingEvent(event: AgUiEvent): event is DeprecatedThinkingEvent {
  return (DEPRECATED_THINKING_EVENT_TYPES as readonly string[]).includes(event.type);
}

/** The reducer cursors the rewrite needs, so the shim itself stays pure. */
export interface ThinkingShimContext {
  /** The active run identifier; the synthesized message identifier is derived from it. */
  readonly runId?: string | undefined;
  /** The reasoning message currently streaming, when one is open. */
  readonly activeReasoningMessageId?: string | undefined;
}

function envelope(event: DeprecatedThinkingEvent) {
  return {
    ...(event.timestamp === undefined ? {} : { timestamp: event.timestamp }),
    ...(Object.hasOwn(event, 'rawEvent') && event.rawEvent !== undefined
      ? { rawEvent: event.rawEvent }
      : {}),
  };
}

/**
 * Rewrites one deprecated thinking event onto the reasoning model.
 *
 * `THINKING_START.title` has no reasoning counterpart and is dropped, which is
 * what the reducer already did with it before the rewrite existed.
 */
export function shimThinkingEvent(
  event: DeprecatedThinkingEvent,
  context: ThinkingShimContext = {},
): ShimmedAgUiEvent {
  const base = envelope(event);
  const streamId = context.activeReasoningMessageId ?? legacyThinkingMessageId(context.runId);
  switch (event.type) {
    case 'THINKING_START':
      return { ...base, type: 'REASONING_START', messageId: LEGACY_THINKING_PHASE_ID };
    case 'THINKING_TEXT_MESSAGE_START':
      return {
        ...base,
        type: 'REASONING_MESSAGE_START',
        messageId: legacyThinkingMessageId(context.runId),
        role: 'reasoning',
      };
    case 'THINKING_TEXT_MESSAGE_CONTENT':
      return { ...base, type: 'REASONING_MESSAGE_CONTENT', messageId: streamId, delta: event.delta };
    case 'THINKING_TEXT_MESSAGE_END':
      return { ...base, type: 'REASONING_MESSAGE_END', messageId: streamId };
    case 'THINKING_END':
      return { ...base, type: 'REASONING_END', messageId: LEGACY_THINKING_PHASE_ID };
    default:
      event satisfies never;
      return event;
  }
}
