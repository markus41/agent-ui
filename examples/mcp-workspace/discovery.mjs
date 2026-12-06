export const discoveryCalendar = {
  name: 'Sample Operations calendar',
  event: 'Returns discovery interview',
  date: '2026-12-09',
  time: '17:00',
  duration: '30',
  participants: 'Nia Okafor, Jamie Chen',
};

export const discoveryContext = {
  goal: 'Understand where the returns approval queue stalls.',
  context: 'The service team records return requests in two queues before a supervisor reviews them.',
  questions: [
    'Who notices when a request stops moving?',
    'Which approval takes the longest?',
  ],
};

export const setupChoices = {
  model: {
    label: 'Model', defaults: 'manual', sample: 'sample',
    options: [{ value: 'manual', label: 'Write your own questions' }, { value: 'sample', label: 'Sample question suggestions' }],
  },
  audio: {
    label: 'Audio', defaults: 'typed', sample: 'sample',
    options: [{ value: 'typed', label: 'Typed notes' }, { value: 'sample', label: 'Sample transcript' }],
  },
  calendar: {
    label: 'Calendar', defaults: 'manual', sample: 'sample',
    options: [{ value: 'manual', label: 'Enter details manually' }, { value: 'sample', label: 'Sample calendar' }],
  },
  methodology: {
    label: 'Methodology', defaults: 'walkthrough', sample: 'interview',
    options: [{ value: 'walkthrough', label: 'Process walkthrough' }, { value: 'interview', label: 'Stakeholder interview' }],
  },
};

export const discoveryServices = [
  { id: 'model', label: 'Model', recovery: 'Write your own questions', detail: 'The model is unavailable. You can still write and review a brief with your own questions.', field: 'model', value: 'manual' },
  { id: 'audio', label: 'Audio', recovery: 'Use typed notes', detail: 'Audio is unavailable. Continue with typed notes.', field: 'audio', value: 'typed' },
  { id: 'calendar', label: 'Calendar', recovery: 'Enter details manually', detail: 'The calendar is unavailable. Enter meeting details manually or keep details already imported.', field: 'calendar', value: 'manual' },
  { id: 'transcription', label: 'Transcription', recovery: 'Continue with typed notes', detail: 'Transcription is unavailable. Continue the brief and capture notes manually.', field: 'audio', value: 'typed' },
];

export function calendarDetails() {
  return {
    title: discoveryCalendar.event,
    date: discoveryCalendar.date,
    time: discoveryCalendar.time,
    duration: discoveryCalendar.duration,
    participants: discoveryCalendar.participants,
  };
}

export function meetingBrief(draft) {
  const start = new Date(`${draft.date}T${draft.time}:00Z`);
  const end = new Date(start.getTime() + Number(draft.duration) * 60000);
  const list = (text, separator) => text.split(separator).map(item => item.trim()).filter(Boolean);
  return {
    title: draft.title.trim(),
    start: start.toISOString(),
    end: end.toISOString(),
    timeZone: 'UTC',
    agenda: [
      { id: 'goal', title: draft.goal.trim() },
      ...list(draft.questions, '\n').map((title, index) => ({ id: `question-${index}`, title })),
    ],
    attendees: list(draft.participants, ',').map((name, index) => ({
      id: `participant-${index}`, name, response: 'none',
    })),
    related: [],
    followUps: [],
  };
}

export function sampleInterview() {
  return meetingBrief({ ...calendarDetails(), goal: discoveryContext.goal, questions: discoveryContext.questions.join('\n') });
}
