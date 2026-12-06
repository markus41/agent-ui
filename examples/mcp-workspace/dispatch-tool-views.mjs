import { dispatchWorkspaces } from './dispatch.mjs';
import { routeChecks, routeCompletion, routeReview, routeSummary } from './dispatch-review.mjs';

const newestCommit = dispatchWorkspaces[0].repos[0].commits[0];

export const dispatchToolViews = [
  {
    name: 'read_dispatch_run_status',
    title: 'Dispatch review run',
    component: 'ActivityLine',
    description: 'Read the completed dispatch review and the scope that still needs evidence.',
    input: 'none',
    sample: {},
    answer() {
      return {
        text: `Dispatch review completed. ${routeCompletion.detail}`,
        props: { activity: 'Dispatch review completed', phase: 'succeeded', detail: routeCompletion.detail },
      };
    },
  },
  {
    name: 'read_dispatch_commit',
    title: 'Dispatch commit receipt',
    component: 'PageHeader',
    description: 'Read the latest sample dispatch commit, including its full revision, author and date.',
    input: 'none',
    sample: {},
    answer() {
      const meta = [
        { label: 'Revision', value: newestCommit.revision },
        { label: 'Author', value: newestCommit.author },
        { label: 'Date', value: newestCommit.date },
      ];
      return {
        text: [newestCommit.title, ...meta.map(fact => `${fact.label}: ${fact.value}`)].join('\n'),
        props: { title: newestCommit.title, meta },
      };
    },
  },
  {
    name: 'read_dispatch_agent_result',
    title: 'Dispatch agent result',
    component: 'WorkItemCard',
    description: 'Read the reviewed task, exact source and four individual checks.',
    input: 'none',
    sample: {},
    answer() {
      const facts = [
        { id: 'source', label: 'Source', value: routeReview.source },
        { id: 'revision', label: 'Revision', value: routeReview.revision },
        ...routeChecks.map(check => ({
          id: check.id,
          label: check.state === 'verified' ? 'Verified' : 'Needs evidence',
          value: check.title,
        })),
      ];
      return {
        text: routeSummary(),
        props: {
          label: 'Dispatch review', title: routeReview.task, statusLabel: '2 of 4 verified', facts,
          note: routeChecks.map(check => check.detail).join(' '),
        },
      };
    },
  },
];
