import { discoveryCalendar, sampleInterview } from './discovery.mjs';
import { sampleInterviewId } from './discovery-outcomes.mjs';
import { interviewTurns } from './discovery-session.mjs';
import { westDockCues } from './discovery-capture.mjs';

const returnsBrief = sampleInterview();
const westDock = {
  title: 'West Dock shift review',
  start: '2026-12-07T16:00:00Z', end: '2026-12-07T16:15:00Z', timeZone: 'UTC',
  attendees: [{ id: 'casey', name: 'Casey Rivera', response: 'accepted' }],
  agenda: [{ id: 'ramp', title: 'Confirm the west ramp inspection' }],
  related: [], followUps: [],
};
const receiving = {
  title: 'Receiving queue follow-up',
  start: '2026-12-12T17:00:00Z', end: '2026-12-12T17:30:00Z', timeZone: 'UTC',
  attendees: [{ id: 'jamie', name: 'Jamie Chen', response: 'none' }],
  agenda: [{ id: 'owners', title: 'Agree who checks receipts before handoff' }],
  related: [], followUps: [],
};

export const discoveryMeetings = [
  { id: sampleInterviewId, status: 'In progress', brief: returnsBrief, organizer: 'Nia Okafor',
    date: discoveryCalendar.date, turns: interviewTurns, recording: null },
  { id: 'west-dock-review', status: 'Recorded', brief: westDock, organizer: 'Casey Rivera', date: '2026-12-07',
    recording: 'west-dock-note.mp3',
    turns: westDockCues.map((cue, index) => ({ id: `dock-${index}`, speaker: 'Casey Rivera', start: cue.startSeconds, text: cue.text })) },
  { id: 'receiving-followup', status: 'Scheduled', brief: receiving, organizer: 'Jamie Chen', date: '2026-12-12',
    turns: [], recording: null },
];

export const meetingStatuses = ['All meetings', 'Scheduled', 'In progress', 'Recorded'];
