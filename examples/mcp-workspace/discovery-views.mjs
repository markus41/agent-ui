import { discoveryCalendar, discoveryContext, discoveryServices, sampleInterview } from './discovery.mjs';
import { interviewOffset, interviewSource, interviewTurns } from './discovery-session.mjs';
import { sampleCaptureFiles, sampleOperatorNote } from './discovery-capture.mjs';
import { returnsDecisions, returnsProcess } from './discovery-outcomes.mjs';
import { discoveryMeetings } from './discovery-meetings.mjs';

const brief = sampleInterview();

export const discoveryViews = [
  {
    name: 'list_discovery_meetings',
    title: 'Discovery meeting directory',
    component: 'RecordList',
    description: 'Read sample meeting titles, dates, participants and status.',
    input: 'none',
    sample: {},
    answer() {
      const label = 'Discovery meeting directory';
      const records = discoveryMeetings.map(meeting => ({
        id: meeting.id, title: meeting.brief.title, kind: meeting.status,
        note: meeting.brief.attendees.map(attendee => attendee.name).join(', '), meta: meeting.date,
      }));
      const text = [label, ...records.map(record =>
        `${record.title} · ${record.kind} · ${record.meta} · ${record.note}`)].join('\n');
      return { text, props: { label, records } };
    },
  },
  {
    name: 'read_discovery_returns_process',
    title: 'Returns approval process',
    component: 'ProcessMap',
    description: 'Read the steps in the sample returns workflow and their transcript timestamps.',
    input: 'none',
    sample: {},
    answer() {
      const label = 'Returns approval process';
      return {
        text: [label, ...returnsProcess.map((step, index) =>
          `${index + 1}. ${step.label}. ${step.description} ${step.source.label}.`)].join('\n'),
        props: { label, steps: returnsProcess, interactive: false },
      };
    },
  },
  {
    name: 'read_discovery_meeting_decisions',
    title: 'Returns interview decisions',
    component: 'DecisionLog',
    description: 'Read the agreed and proposed changes with their source timestamps.',
    input: 'none',
    sample: {},
    answer() {
      const label = 'Returns interview decisions';
      const decisions = returnsDecisions.map(({ source, ...decision }) => ({
        ...decision, text: `${decision.text} ${source.label}.`,
      }));
      return {
        text: [label, ...decisions.map(decision =>
          `${decision.status === 'agreed' ? 'Agreed' : 'Proposed'} · ${decision.decidedBy}: ${decision.text}`)].join('\n'),
        props: { label, decisions, timeZone: 'UTC' },
      };
    },
  },
  {
    name: 'read_discovery_capture_files',
    title: 'Sample capture files',
    component: 'FileUpload',
    description: 'Read the names, types, and readiness of the two West Dock sample files.',
    input: 'none',
    sample: {},
    answer() {
      const label = 'West Dock sample capture files';
      const help = 'Read-only example. Both files are ready.';
      const text = [label, help, ...sampleCaptureFiles.map(file => `${file.name} · ${file.mediaType}`)].join('\n');
      return { text, props: { label, help, selectedFiles: sampleCaptureFiles, disabled: true } };
    },
  },
  {
    name: 'read_discovery_operator_note',
    title: 'Discovery sample operator note',
    component: 'Textarea',
    description: 'Read the fictional note offered by the Live Discovery notepad.',
    input: 'none',
    sample: {},
    answer() {
      const label = 'Discovery sample operator note';
      return { text: `${label}\n${sampleOperatorNote}`, props: { label, value: sampleOperatorNote, readOnly: true, rows: 3 } };
    },
  },
  {
    name: 'read_discovery_interview_transcript',
    title: 'Returns interview transcript',
    component: 'TranscriptViewer',
    description: 'Read the attributed turns in the sample returns interview.',
    input: 'none',
    sample: {},
    answer() {
      const label = 'Returns interview · ' + interviewSource;
      const text = [label, ...interviewTurns.map(turn =>
        `${interviewOffset(turn.start)} · ${turn.speaker}: ${turn.text}`,
      )].join('\n');
      return { text, props: { label, turns: interviewTurns, currentTime: interviewTurns.at(-1).start, disabled: true } };
    },
  },
  {
    name: 'read_discovery_brief',
    title: 'Discovery interview brief',
    component: 'MeetingBrief',
    description: 'Read the fictional interview agenda and participants.',
    input: 'none',
    sample: {},
    answer() {
      const text = [
        brief.title, `${brief.start} to ${brief.end}`,
        `Participants: ${brief.attendees.map(person => person.name).join(', ')}`,
        `Goal: ${discoveryContext.goal}`,
        ...discoveryContext.questions,
      ].join('\n');
      return { text, props: { brief } };
    },
  },
  {
    name: 'read_discovery_calendar',
    title: 'Discovery calendar event',
    component: 'MeetingList',
    description: 'Read the event that supplies the sample prefill.',
    input: 'none',
    sample: {},
    answer() {
      const label = discoveryCalendar.name;
      return {
        text: `${label}: ${brief.title}. ${brief.start} to ${brief.end}. Organizer: Nia Okafor.`,
        props: {
          label, disabled: true,
          range: { start: `${discoveryCalendar.date}T00:00:00Z`, end: `${discoveryCalendar.date}T23:59:59Z` },
          meetings: [{
            key: 'returns-discovery', subject: brief.title, start: brief.start, end: brief.end,
            isOrganizer: false, organizerName: 'Nia Okafor',
          }],
        },
      };
    },
  },
  {
    name: 'read_discovery_transcription_status',
    title: 'Discovery transcription status',
    component: 'HonestState',
    description: 'Read the simulated outage and the workflow still available.',
    input: 'none',
    sample: {},
    answer() {
      const text = discoveryServices.find(service => service.id === 'transcription').detail;
      return {
        text,
        props: { label: 'Discovery transcription', status: 'unavailable', unavailableCopy: text },
      };
    },
  },
];
