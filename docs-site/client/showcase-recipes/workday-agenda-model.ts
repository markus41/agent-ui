import type { AvailabilityProposal, AvailabilitySlot } from '../../../packages/core/dist/components/availability-picker/availability-picker.js';
import type { RequestedMeeting } from '../../../packages/core/dist/components/meeting-list/meeting-list.js';
import type { Schedule } from '../../../packages/core/dist/components/schedule-grid/schedule-grid.js';
import { workdayAttendees, workdaySlotMinutes, workdayStart, workdayTimeZone } from '../../../examples/mcp-workspace/workday-views.mjs';

export const timeZone = workdayTimeZone;
const start = workdayStart;
const slotMinutes = workdaySlotMinutes;
export const durations = [30, 60];

export function at(index: number, advanceMinutes = 0) {
  return new Date(Date.parse(start) + (slotMinutes * index + advanceMinutes) * 60_000).toISOString();
}

export const calendarRange = { start: at(-17), end: at(31) };
export const meetings: readonly RequestedMeeting[] = [
  { key: 'load-bay', subject: 'Loading bay safety briefing', start: at(1), end: at(3), isOrganizer: true },
  { key: 'handoff', subject: 'West Dock handoff', start: at(2), end: at(3), isOrganizer: false, organizerName: 'Casey Rivera' },
];

const attendees: Schedule['attendees'] = workdayAttendees;

function slot(index: number, duration: number): AvailabilitySlot {
  const id = 'workday-' + index;
  const span = duration / slotMinutes;
  const window = (row: Schedule['attendees'][number]) => row.availability.slice(index, index + span);
  const end = at(index, duration);
  const time = { id, start: at(index), end };
  if (attendees.some(row => window(row).includes('oof'))) {
    return { ...time, status: 'conflict', statusDetail: 'Outside working hours' };
  }
  const busy = attendees.filter(row => window(row).includes('busy'));
  if (busy.length) return { ...time, status: 'busy', statusDetail: busy.map(row => row.name).join(' and ') + ' already booked' };
  if (attendees.some(row => window(row).includes('tentative'))) {
    return { ...time, status: 'tentative', statusDetail: 'Jamie Chen is tentative' };
  }
  return { ...time, status: 'free' };
}

export function makeProposal(durationMinutes: number, selectedSlotId: string): AvailabilityProposal {
  return {
    title: 'Reschedule West Dock handoff', attendeeSummary: 'Casey Rivera and Jamie Chen',
    timeZone, durationMinutes, durationOptions: durations,
    slots: [0, 2, 3, 5].map(index => slot(index, durationMinutes)), selectedSlotId,
  };
}

export function makeSchedule(proposal: AvailabilityProposal): Schedule {
  return {
    timeZone, start, slotMinutes, durationMinutes: proposal.durationMinutes, attendees,
    suggestions: proposal.slots.filter(item => item.status === 'free' || item.status === 'tentative').map(item => ({
      id: item.id, start: item.start, end: item.end, conflictCount: item.status === 'free' ? 0 : 1,
      ...(item.statusDetail && { statusDetail: item.statusDetail }),
    })),
    selectedSuggestionId: proposal.selectedSlotId,
  };
}
