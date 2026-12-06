import { describe, expect, it } from 'vitest';
import { createAgentRunViewModel, reduceAgUiEvents } from './reducer.js';
import {
  APPROVAL_STATE_KEY,
  selectApprovalPhase,
  selectPendingApprovals,
  selectReasoning,
  selectRunState,
  selectToolCall,
} from './selectors.js';

const RUN_STARTED = { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' } as const;

function withState(state: unknown) {
  return reduceAgUiEvents(createAgentRunViewModel(), [
    RUN_STARTED,
    { type: 'STATE_SNAPSHOT', snapshot: state },
  ]);
}

function withCall(state: unknown, result?: string) {
  return reduceAgUiEvents(createAgentRunViewModel(), [
    RUN_STARTED,
    { type: 'TOOL_CALL_START', toolCallId: 'call-1', toolCallName: 'refund' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'call-1', delta: '{"amount":10}' },
    { type: 'TOOL_CALL_END', toolCallId: 'call-1' },
    { type: 'STATE_SNAPSHOT', snapshot: state },
    ...(result === undefined
      ? []
      : [{ type: 'TOOL_CALL_RESULT', messageId: 'm1', toolCallId: 'call-1', content: result }]),
  ]);
}

describe('AG-UI approval selectors', () => {
  it('names the documented state key', () => {
    expect(APPROVAL_STATE_KEY).toBe('approvals');
  });

  it('reads the pending, approved and rejected phases from shared state', () => {
    expect(
      selectApprovalPhase(withState({ approvals: { 'call-1': { status: 'pending' } } }), 'call-1'),
    ).toBe('pending');
    expect(
      selectApprovalPhase(withState({ approvals: { 'call-1': { status: 'approved' } } }), 'call-1'),
    ).toBe('approved');
    expect(
      selectApprovalPhase(withState({ approvals: { 'call-1': { status: 'rejected' } } }), 'call-1'),
    ).toBe('rejected');
  });

  it('accepts the catalog spellings and boolean markers the surfaces already use', () => {
    const cases: readonly [unknown, string][] = [
      [{ status: 'awaiting-approval' }, 'pending'],
      [{ status: 'denied' }, 'rejected'],
      [{ decision: 'DECLINED' }, 'rejected'],
      [{ approved: true }, 'approved'],
      [{ approved: false }, 'rejected'],
      ['approved', 'approved'],
      [true, 'approved'],
      [false, 'rejected'],
    ];
    for (const [marker, expected] of cases) {
      expect(selectApprovalPhase(withState({ approvals: { 'call-1': marker } }), 'call-1')).toBe(
        expected,
      );
    }
  });

  it('reports none for an unknown call, an unreadable marker, and a non-object state', () => {
    expect(selectApprovalPhase(withState({ approvals: {} }), 'call-1')).toBe('none');
    expect(
      selectApprovalPhase(withState({ approvals: { 'call-1': { status: 'shipped' } } }), 'call-1'),
    ).toBe('none');
    expect(selectApprovalPhase(withState('not-an-object'), 'call-1')).toBe('none');
    expect(selectApprovalPhase(createAgentRunViewModel(), 'call-1')).toBe('none');
  });

  it('falls back to a tool-call result marker and never reads prose as a decision', () => {
    expect(selectApprovalPhase(withCall({ other: true }, '{"approval":"approved"}'), 'call-1')).toBe(
      'approved',
    );
    expect(selectApprovalPhase(withCall({ other: true }, '{"status":"declined"}'), 'call-1')).toBe(
      'rejected',
    );
    expect(
      selectApprovalPhase(withCall({ other: true }, 'the operator approved this'), 'call-1'),
    ).toBe('none');
  });

  it('lets shared state override a contradicting tool result', () => {
    const snapshot = withCall(
      { approvals: { 'call-1': { status: 'rejected' } } },
      '{"approved":true}',
    );
    expect(selectApprovalPhase(snapshot, 'call-1')).toBe('rejected');
  });

  it('lists pending approvals in host-written order with the tool name when known', () => {
    const snapshot = withCall({
      approvals: {
        'call-2': { status: 'pending' },
        'call-1': { status: 'pending' },
        'call-3': { status: 'approved' },
      },
    });
    expect(selectPendingApprovals(snapshot)).toEqual([
      { toolCallId: 'call-2' },
      { toolCallId: 'call-1', toolName: 'refund' },
    ]);
  });

  it('reflects a mid-conversation delta without a new snapshot', () => {
    const pending = withCall({ approvals: { 'call-1': { status: 'pending' } } });
    const approved = reduceAgUiEvents(pending, [
      {
        type: 'STATE_DELTA',
        delta: [{ op: 'replace', path: '/approvals/call-1/status', value: 'approved' }],
      },
    ]);
    expect(selectApprovalPhase(pending, 'call-1')).toBe('pending');
    expect(selectApprovalPhase(approved, 'call-1')).toBe('approved');
    expect(selectPendingApprovals(approved)).toEqual([]);
  });

  it('selects run state, one tool call, and the reasoning list', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'STATE_SNAPSHOT', snapshot: { approvals: {}, revision: 3 } },
      { type: 'TOOL_CALL_START', toolCallId: 'call-1', toolCallName: 'refund' },
      { type: 'TOOL_CALL_END', toolCallId: 'call-1' },
      { type: 'REASONING_MESSAGE_START', messageId: 'r1', role: 'reasoning' },
      { type: 'REASONING_MESSAGE_CONTENT', messageId: 'r1', delta: 'Checking the balance.' },
      { type: 'REASONING_MESSAGE_END', messageId: 'r1' },
    ]);
    expect(selectRunState(snapshot)).toEqual({ approvals: {}, revision: 3 });
    expect(selectToolCall(snapshot, 'call-1')).toMatchObject({ id: 'call-1', name: 'refund' });
    expect(selectToolCall(snapshot, 'missing')).toBeUndefined();
    expect(selectReasoning(snapshot)).toEqual([
      { id: 'r1', summary: 'Checking the balance.', status: 'complete' },
    ]);
  });
});
