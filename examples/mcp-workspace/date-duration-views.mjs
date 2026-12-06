export const workdayRangeExamples = [
  { id: 'overnight', title: 'Overnight handoff', value: { startLocal: '2026-12-09T23:45', timeZone: 'America/Los_Angeles', durationMinutes: 30 } },
  { id: 'skipped', title: 'Skipped time', value: { startLocal: '2026-03-08T02:15', timeZone: 'America/Los_Angeles', durationMinutes: 30 } },
  { id: 'repeated', title: 'Repeated time', value: { startLocal: '2026-11-01T01:30', timeZone: 'America/Los_Angeles', durationMinutes: 45 } },
];

export const workdayTimeZones = ['America/Los_Angeles', 'America/New_York', 'Europe/London', 'UTC'];

export const dateDurationViews = [
  {
    name: 'show_dispatch_overnight_handoff', title: 'Dispatch overnight handoff', component: 'DateDurationInput',
    resourceId: 'dispatch-overnight-handoff',
    description: 'Read the local date, time zone and elapsed duration of the West Dock overnight handoff.',
    input: 'none', sample: {},
    answer() {
      return {
        text: 'West Dock overnight handoff. Starts Wednesday, Dec 9 at 11:45 p.m. PST. Ends Thursday, Dec 10 at 12:15 a.m. PST. Elapsed duration 30 minutes. Time zone America/Los_Angeles.',
        props: { label: 'West Dock overnight handoff', value: workdayRangeExamples[0].value, timeZones: workdayTimeZones, disabled: true },
      };
    },
  },
];
