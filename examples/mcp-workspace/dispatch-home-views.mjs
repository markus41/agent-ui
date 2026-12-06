import { completionNotice, connectionSnapshot, notificationSources } from './dispatch-home.mjs';

export const dispatchHomeViews = [
  {
    name: 'read_dispatch_connection',
    title: 'Dispatch connection status',
    component: 'StatePanel',
    description: 'Read the linked review host, its sample connection state, and the access granted.',
    input: 'none',
    sample: {},
    answer() {
      const { fields } = connectionSnapshot('healthy');
      return {
        text: fields.map(({ path, value }) => `${path}: ${value}`).join('\n'),
        props: { label: 'Dispatch connection status', fields, changes: [], conflict: '' },
      };
    },
  },
  {
    name: 'read_dispatch_capabilities',
    title: 'Dispatch host capabilities',
    component: 'CapabilityChecklist',
    description: 'Read which review capabilities are ready for the sample session.',
    input: 'none',
    sample: {},
    answer() {
      const { items } = connectionSnapshot('healthy');
      return {
        text: items.map(({ name, reason }) => `${name}: Ready. ${reason}`).join('\n'),
        props: { label: 'Dispatch host capabilities', items },
      };
    },
  },
  {
    name: 'read_dispatch_notification',
    title: 'Dispatch completion notice',
    component: 'Toast',
    description: 'Read the latest sample review completion, with its source and elapsed time.',
    input: 'none',
    sample: {},
    answer() {
      const notice = completionNotice;
      const source = notificationSources.find(item => item.id === notice.source)?.name;
      const message = `${notice.title}. ${source} · ${notice.elapsed}. ${notice.detail}`;
      return { text: message, props: { message, tone: notice.tone } };
    },
  },
];
