export const usagePeriods = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'];

const observations = [
  ['2026-12-07', 28, 'Morning recorder closed the previous intake batch.'],
  ['2026-12-08', 41, 'West Dock imports lifted completed runs.'],
  ['2026-12-09', 35, 'The archive queue cleared after the afternoon check.'],
];
const estimates = [
  ['2026-12-07', 32, 'Booking model before the morning recorder opened.'],
  ['2026-12-08', 38, 'West Dock intake estimate from the previous evening.'],
  ['2026-12-09', 37, 'Archive demand estimate from the planned checks.'],
  ['2026-12-10', 45, 'Planned import volume. No observed count is available yet.'],
];

function usageRows(kind, rows) {
  return rows.map(([date, runs, note]) => ({
    id: kind.toLowerCase() + '-' + date, kind, date, runs, note,
  }));
}

export const usageReadings = [
  ...usageRows('Observed', observations),
  ...usageRows('Estimated', estimates),
];

export const usageChart = {
  kind: 'line',
  label: 'Completed runs by day',
  note: 'UTC · Observed counts and planning estimates',
  categoryKind: 'date',
  categories: usagePeriods,
  series: ['Observed', 'Estimated'].map(name => ({
    name, values: usageReadings.filter(item => item.kind === name).map(item => item.runs),
  })),
};

export function usageEvents(reading) {
  return [{
    id: reading.id, title: reading.kind + ' · ' + reading.runs + ' runs',
    at: reading.date + 'T12:00:00Z', detail: reading.note, tone: reading.kind === 'Observed' ? 'info' : 'neutral',
  }];
}

export const usageReviewViews = [
  {
    name: 'read_sample_usage_chart', title: 'Usage observations and estimates', component: 'Chart',
    resourceId: 'sample-usage-chart', description: 'Read observed review runs and estimates across four sample dates.',
    input: 'none', sample: {},
    answer() {
      return {
        text: usageChart.label + '\n' + usageReadings.map(row => row.date + ' · ' + row.kind + ' · ' + row.runs + ' runs').join('\n')
          + '\n2026-12-10 has no observed count.',
        props: usageChart,
      };
    },
  },
  {
    name: 'read_sample_usage_events', title: 'Usage event evidence', component: 'Timeline',
    resourceId: 'sample-usage-events', description: 'Read the reported West Dock event behind the 41 observed runs.',
    input: 'none', sample: {},
    answer() {
      const reading = usageReadings[1];
      const entries = usageEvents(reading);
      return { text: reading.date + ' · ' + entries[0].title + '\n' + reading.note,
        props: { label: 'West Dock usage evidence', entries } };
    },
  },
];
