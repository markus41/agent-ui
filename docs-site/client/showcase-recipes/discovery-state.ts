import { calendarDetails, setupChoices } from '../../../examples/mcp-workspace/discovery.mjs';

export type Setup = Record<'model' | 'audio' | 'calendar' | 'methodology', string>;
export type SetupField = keyof Setup;
export type Draft = Record<'title' | 'date' | 'time' | 'duration' | 'participants' | 'goal' | 'context' | 'questions', string>;
export type DraftField = keyof Draft;
export type Service = 'model' | 'audio' | 'calendar' | 'transcription';

export function setupDefaults(kind: 'defaults' | 'sample'): Setup {
  return {
    model: setupChoices.model[kind], audio: setupChoices.audio[kind],
    calendar: setupChoices.calendar[kind], methodology: setupChoices.methodology[kind],
  };
}

export const blankDraft: Draft = {
  title: '', date: '', time: '', duration: '30', participants: '', goal: '', context: '', questions: '',
};

export function importCalendar(draft: Draft, edited: ReadonlySet<string>): Draft {
  const sample = calendarDetails();
  return {
    ...draft,
    title: edited.has('title') ? draft.title : sample.title,
    date: edited.has('date') ? draft.date : sample.date,
    time: edited.has('time') ? draft.time : sample.time,
    duration: edited.has('duration') ? draft.duration : sample.duration,
    participants: edited.has('participants') ? draft.participants : sample.participants,
  };
}

type Problem = { key: DraftField; message: string };

export function validateDraft(draft: Draft): Problem | undefined {
  const date = Date.parse(`${draft.date}T${draft.time}:00Z`);
  const duration = Number(draft.duration);
  const participants = draft.participants.split(',').map(item => item.trim()).filter(Boolean);
  const questions = draft.questions.split('\n').map(item => item.trim()).filter(Boolean);
  if (!draft.title.trim()) return { key: 'title', message: 'Enter a meeting title.' };
  if (!draft.date || !Number.isFinite(date) || !draft.time) return {
    key: !draft.date || (draft.time && !Number.isFinite(date)) ? 'date' : 'time',
    message: 'Enter a meeting date and UTC start time.',
  };
  if (!Number.isInteger(duration) || duration < 1 || duration > 300) return { key: 'duration', message: 'Enter a duration from 1 to 300 minutes.' };
  if (!participants.length || participants.length > 12 || participants.some(item => item.length > 160)) {
    return { key: 'participants', message: 'Enter 1 to 12 participant names, separated by commas.' };
  }
  if (!draft.goal.trim()) return { key: 'goal', message: 'Describe the meeting goal.' };
  if (!questions.length || questions.length > 12 || questions.some(item => item.length > 300)) {
    return { key: 'questions', message: 'Enter 1 to 12 questions, one per line and no more than 300 characters each.' };
  }
}
