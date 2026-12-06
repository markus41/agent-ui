export const questionLimit = 360;

export type QuestionStatus = 'Suggested' | 'Edited' | 'Reviewed';

type QuestionFixture = {
  topic: string;
  prompt: string;
  status: QuestionStatus;
  reason: string;
  source: {
    title: string;
    section: string;
    excerpt: string;
  };
};

export const questions = {
  'shift-handoff': {
    topic: 'Shift handoff',
    prompt: 'When an issue carries over to the next shift, who takes ownership and where do they confirm it?',
    status: 'Suggested',
    reason: 'The handoff notes describe where unresolved work goes. They leave ownership open.',
    source: {
      title: 'Dispatch handoff notes',
      section: '§ 2 · Shift change',
      excerpt: 'Open issues move to the shared dispatch queue at shift change. The outgoing lead posts a queue link in the shift log. The notes do not specify who accepts ownership after the handoff.',
    },
  },
  'alert-routing': {
    topic: 'Alert routing',
    prompt: 'Which dock alerts need a direct call, and which can wait in the overnight queue?',
    status: 'Edited',
    reason: 'Two alert paths are already in use. The team needs a clear threshold for escalation.',
    source: {
      title: 'Night dispatch runbook',
      section: '§ 4 · Alerts',
      excerpt: 'Alerts go to the overnight queue by default. Dispatch can contact the duty lead directly when an issue cannot wait until the next handoff.',
    },
  },
  'daily-record': {
    topic: 'Decision log',
    prompt: 'Where should dispatch record a decision that changes the next shift’s plan?',
    status: 'Reviewed',
    reason: 'The meeting lead verified the location and wants everyone to use the same record.',
    source: {
      title: 'Operations meeting brief',
      section: '§ 1 · Decisions',
      excerpt: 'Write every decision that changes the next shift’s plan in the shift log. Include the owner, the decision, and the first shift it affects.',
    },
  },
} satisfies Record<string, QuestionFixture>;

export type QuestionId = keyof typeof questions;

export function isQuestionId(value: string): value is QuestionId {
  return Object.hasOwn(questions, value);
}

export const questionIds = Object.keys(questions).filter(isQuestionId);
export const firstQuestion: QuestionId = 'shift-handoff';

function key(id: QuestionId) {
  return `aui:question-bank:v1:${id}`;
}

export function readSavedQuestion(id: QuestionId) {
  try {
    const saved = sessionStorage.getItem(key(id));
    return saved && saved.trim() && saved.length <= questionLimit ? saved : null;
  } catch {
    return null;
  }
}

export function writeSavedQuestion(id: QuestionId, prompt: string) {
  try {
    sessionStorage.setItem(key(id), prompt);
    return true;
  } catch {
    return false;
  }
}
