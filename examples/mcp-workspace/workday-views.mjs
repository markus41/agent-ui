export const workdayTimeZone = 'America/Los_Angeles';
export const workdayStart = '2026-12-09T16:30:00.000Z';
export const workdaySlotMinutes = 30;
export const workdayAttendees = [
  { id: 'casey', name: 'Casey Rivera', workingHours: { startMinute: 540, endMinute: 1020 },
    availability: ['oof', 'busy', 'busy', 'free', 'free', 'free', 'free'] },
  { id: 'jamie', name: 'Jamie Chen', workingHours: { startMinute: 540, endMinute: 1020 },
    availability: ['oof', 'free', 'busy', 'free', 'free', 'tentative', 'free'] },
];

export const workdayFolders = [
  { key: 'shift', title: 'Shift evidence', detail: 'Harbor Archive / Shift evidence' },
  { key: 'inspections', title: 'Inspections', detail: 'Harbor Archive / Inspections' },
];

export const workdayUnfiledEvidence = [
  { key: 'note', title: 'West Dock note.txt', kind: 'file', detail: 'Suggested: Shift evidence' },
  { key: 'checklist', title: 'Ramp checklist.txt', kind: 'file', detail: 'Suggested: Inspections' },
];

export const workdayViews = [
  {
    name: 'show_dispatch_workday_availability', title: 'Dispatch workday availability', component: 'ScheduleGrid',
    resourceId: 'dispatch-workday-availability', description: 'Compare the West Dock attendees against their working hours and existing meetings.',
    input: 'none', sample: {},
    answer() {
      return {
        text: 'Wednesday, December 9 · America/Los_Angeles. Casey Rivera and Jamie Chen both work 9:00 a.m. to 5:00 p.m. Pacific. Both are out at 8:30 a.m. and booked at 9:30 a.m. Both are free from 10:00 to 11:00 a.m. Jamie is tentative at 11:00 a.m.',
        props: { label: 'West Dock attendee availability', disabled: true,
          schedule: { timeZone: workdayTimeZone, start: workdayStart, slotMinutes: workdaySlotMinutes,
            durationMinutes: 30, attendees: workdayAttendees, suggestions: [] } },
      };
    },
  },
  {
    name: 'list_dispatch_unfiled_evidence', title: 'Dispatch unfiled evidence', component: 'FactGrid',
    resourceId: 'dispatch-unfiled-evidence', description: 'Read what is still awaiting filing and the suggested folder for each file.',
    input: 'none', sample: {},
    answer() {
      const label = 'Unfiled evidence';
      return {
        text: [label, ...workdayUnfiledEvidence.map(file => file.title + ' · ' + file.detail)].join('\n'),
        props: { label, facts: workdayUnfiledEvidence.map(file => ({
          id: file.key, term: file.title, value: file.detail.replace('Suggested: ', ''), note: 'Suggested folder',
        })) },
      };
    },
  },
];
