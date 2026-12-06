export const transcriptHandoff = [
  { id: 'request', speaker: 'user', speakerLabel: 'Mara · User', content: 'What must I confirm before opening the west dock?', at: '09:40', status: 'complete' },
  { id: 'triage', speaker: 'agent', speakerLabel: 'Dispatch assistant · Agent', content: 'I’ll ask the inventory assistant to check the overnight log.', at: '09:41', status: 'complete' },
  { id: 'lookup', speaker: 'agent', speakerLabel: 'Inventory assistant · Subagent', content: 'The spare loading ramp is on bay 2. Its inspection is due Friday.', at: '09:42', status: 'complete' },
  { id: 'handoff', speaker: 'agent', speakerLabel: 'Jo · Shift lead character', content: 'Keep the ramp closed until Casey signs the inspection.', at: '09:43', status: 'complete' },
] as const;
