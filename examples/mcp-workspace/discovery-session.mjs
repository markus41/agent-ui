export const interviewSource = 'Sample interview transcript';
export const interviewDuration = 24;

export const interviewTurns = [
  { id: 'start', speaker: 'Nia Okafor', start: 0, end: 6, text: 'Let’s start with the returns queue. Who notices when a request stops moving?' },
  { id: 'queue', speaker: 'Jamie Chen', start: 6, end: 12, text: 'The service desk checks the returns queue each morning. A stalled request usually needs a supervisor. Let’s keep the morning check with the service desk.' },
  { id: 'approval', speaker: 'Nia Okafor', start: 12, end: 18, text: 'Which approval takes the longest? Is it the supervisor review or the finance check?' },
  { id: 'handoff', speaker: 'Jamie Chen', start: 18, end: 24, text: 'The supervisor review is usually quick. The finance check waits for the next handoff, especially when a receipt is missing. I’ll confirm who checks receipts. We could move that check before handoff.' },
];

export const interviewMentions = [
  { id: 'returns-queue', label: 'Returns queue', turnId: 'queue', note: 'Where the service desk spots stalled requests.' },
  { id: 'supervisor-review', label: 'Supervisor review', turnId: 'approval', note: 'The interview distinguishes this approval from the finance check.' },
  { id: 'finance-check', label: 'Finance check', turnId: 'handoff', note: 'A missing receipt can delay the next handoff.' },
].flatMap(mention => {
  const turn = interviewTurns.find(item => item.id === mention.turnId);
  return turn ? [{ ...mention, turn }] : [];
});

/** @param {number} seconds */
export function interviewOffset(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
