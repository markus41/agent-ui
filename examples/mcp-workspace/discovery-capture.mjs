export const enrollmentPrompts = [
  'Read the return request number and pause.',
  'Describe the last step before the supervisor reviews it.',
];

export const westDockCues = [
  { startSeconds: 0, text: 'The west ramp needs a safety check.' },
  { startSeconds: 2.84, text: 'Ask Casey to post the inspection result before the shift changes.' },
];

export const sampleCaptureFiles = [
  { id: 'audio', name: 'west-dock-note.mp3', mediaType: 'audio/mpeg', status: 'complete' },
  { id: 'transcript', name: 'west-dock-note.txt', mediaType: 'text/plain', status: 'complete' },
];

export const sampleOperatorNote = 'Confirm who takes ownership when a return reaches the supervisor queue.';
