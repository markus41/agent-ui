export const dashboardDevices = [
  { id: 'local', label: 'Local workstation', location: 'This browser', runtime: 'Harbor Text', status: 'Ready', lastSeen: '18:00 UTC', contexts: ['personal', 'business'] },
  { id: 'game', label: 'Art review workstation', location: 'Linked sample', runtime: 'Frame reviewer', status: 'Unreachable', lastSeen: '17:30 UTC', contexts: ['game'] },
  { id: 'review', label: 'Linked review host', location: 'Linked sample', runtime: 'Harbor Vision', status: 'Ready', lastSeen: '18:00 UTC', contexts: ['research', 'business'] },
  { id: 'archive', label: 'Archive reader', location: 'Linked sample', runtime: 'Evidence indexer', status: 'Stale', lastSeen: '17:42 UTC', contexts: ['personal', 'research'] },
];

export const dashboardContexts = [
  { id: 'personal', label: 'Personal', first: 'local', density: 'comfortable', priority: 'Check local availability before opening personal work.' },
  { id: 'game', label: 'Game', first: 'game', density: 'comfortable', priority: 'Check the frame review station before reopening the latest captures.' },
  { id: 'business', label: 'Business', first: 'local', density: 'compact', priority: 'Check the dispatch pool and current worker health.' },
  { id: 'research', label: 'Research', first: 'review', density: 'compact', priority: 'Check evidence access and the last known archive state.' },
];

export const deviceDashboardViews = [
  {
    name: 'read_dashboard_device_status', resourceId: 'dashboard-device-status', title: 'Connected device status',
    component: 'StatePanel', input: 'none', sample: {},
    description: 'Read readiness, runtime, and freshness for the four sample devices.',
    answer() {
      const fields = dashboardDevices.map(device => ({
        id: device.id, path: device.label, value: device.status + ' · ' + device.runtime + ' · Last seen ' + device.lastSeen,
      }));
      return { text: fields.map(field => field.path + ': ' + field.value).join('\n'),
        props: { label: 'Sample device status', fields, changes: [], conflict: '' } };
    },
  },
  {
    name: 'read_dashboard_context_priority', resourceId: 'dashboard-context-priority', title: 'Device dashboard priorities',
    component: 'FactGrid', input: 'none', sample: {},
    description: 'Compare the first priority across the Personal, Game, Business and Research views.',
    answer() {
      const facts = dashboardContexts.map(context => ({
        id: context.id, term: context.label, value: context.priority,
      }));
      return { text: facts.map(fact => fact.term + ': ' + fact.value).join('\n'),
        props: { label: 'Dashboard context priorities', facts } };
    },
  },
];
