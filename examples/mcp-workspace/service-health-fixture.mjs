export const serviceAccounts = [
  {
    key: 'linked-review', label: 'Review team', provider: 'Harbor Lab', lifecycle: 'Degraded',
    running: 4, limit: 6, trend: 'Up from 3 active runs at 17:30 UTC',
    incident: {
      failure: 'Render queue timeout', affected: 'New page captures', usable: 'Text review and accepted reports',
      lastSuccess: '17:40 UTC', recovery: 'Refresh the sample capture worker',
      events: [
        { id: 'timeout', title: 'New capture timed out', at: '17:55 UTC', detail: 'Text review continued.' },
        { id: 'last-success', title: 'Last capture finished', at: '17:40 UTC', detail: 'The accepted West Dock report was available.' },
      ],
    },
  },
  {
    key: 'local-text', label: 'Local text', provider: 'Harbor Lab', lifecycle: 'Ready',
    running: 2, limit: 4, trend: 'Steady since 17:30 UTC',
  },
  {
    key: 'archive', label: 'Archive index', provider: 'Harbor Records', lifecycle: 'Cooling down',
    running: 0, limit: 3, trend: 'Down from 2 active runs at 17:30 UTC',
  },
];

export const capacityWindow = {
  title: 'Overnight review capacity',
  periods: ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30'],
  series: [{ name: 'Active runs', values: [4, 5, 6, 8, 7] }],
  referenceLines: [{ label: 'Review threshold', value: 7 }],
  summary: 'Observed 4, 5 and 6 active runs at 17:00, 17:30 and 18:00 UTC. Forecast 8 at 18:30 and 7 at 19:00. The review threshold is 7. No observation or estimate is available for 19:30.',
};

export function accountRow(account) {
  return {
    title: account.label, meta: account.provider + ' · ' + account.running + ' of ' + account.limit + ' runs active',
    snippet: account.trend, rowState: account.lifecycle,
  };
}

export const capacityChart = {
  kind: 'line', label: capacityWindow.title, note: 'Active runs · UTC · forecasts start at 18:30',
  categories: capacityWindow.periods, series: capacityWindow.series, referenceLines: capacityWindow.referenceLines,
};

export const serviceHealthViews = [
  {
    name: 'read_service_account_health', resourceId: 'service-account-health', title: 'Review account incident',
    component: 'StatePanel', input: 'none', sample: {},
    description: 'Read the affected operation and what remains available on the sample account.',
    answer() {
      const [account] = serviceAccounts;
      const incident = account.incident;
      const fields = [
        { id: 'account', path: 'Account', value: account.label + ' · ' + account.provider },
        { id: 'failure', path: 'Failure', value: incident.failure },
        { id: 'scope', path: 'Affected', value: incident.affected },
        { id: 'available', path: 'Available', value: incident.usable },
        { id: 'last', path: 'Last success', value: incident.lastSuccess },
        { id: 'recovery', path: 'Recovery', value: incident.recovery },
      ];
      return { text: fields.map(field => field.path + ': ' + field.value).join('\n'),
        props: { label: 'Review account incident', fields, changes: [], conflict: '' } };
    },
  },
  {
    name: 'read_service_capacity_window', resourceId: 'service-capacity-window', title: 'Overnight capacity forecast',
    component: 'Chart', input: 'none', sample: {},
    description: 'Read the forecast alongside the observed loads and the review threshold.',
    answer() {
      return { text: capacityWindow.title + '\n' + capacityWindow.summary, props: { ...capacityChart, note: capacityWindow.summary } };
    },
  },
];
