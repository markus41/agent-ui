import { interviewOffset, interviewTurns } from './discovery-session.mjs';

export const sampleInterviewId = 'returns-discovery';

/** @param {string} id */
export function interviewCitation(id) {
  const turn = interviewTurns.find(candidate => candidate.id === id);
  if (!turn) throw new Error('Unknown sample transcript turn: ' + id);
  return { id, label: `Transcript ${interviewOffset(turn.start)}` };
}

export const returnsProcess = [
  { id: 'queue', label: 'Check the returns queue', description: 'The service desk checks each morning for stalled requests.', source: interviewCitation('queue') },
  { id: 'supervisor', label: 'Request supervisor review', description: 'A stalled request usually needs a supervisor.', source: interviewCitation('queue') },
  { id: 'finance', label: 'Hand off to Finance', description: 'The finance check waits for the next handoff, especially when a receipt is missing.', source: interviewCitation('handoff') },
];

export const returnsDecisions = [
  { id: 'daily-check', text: 'Keep the morning returns check with the service desk.', status: 'agreed',
    decidedBy: 'Jamie Chen', at: '2026-12-09T17:00:06Z', source: interviewCitation('queue') },
  { id: 'receipt-before-handoff', text: 'Move the receipt check before the finance handoff.', status: 'proposed',
    decidedBy: 'Jamie Chen', at: '2026-12-09T17:00:18Z', source: interviewCitation('handoff') },
];

export const returnsAssignments = [
  { id: 'receipt-owner', title: 'Confirm who checks missing receipts', assignee: 'Jamie Chen',
    description: 'Bring the owner back to the next interview.', status: 'pending', source: interviewCitation('handoff') },
];
