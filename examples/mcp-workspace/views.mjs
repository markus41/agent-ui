import { harborEvidence, queueContent, reviews, teams } from './reviews.mjs';
import { dispatchProjects, dispatchWorkspaces, worktreeDetails } from './dispatch.mjs';
import { dispatchToolViews } from './dispatch-tool-views.mjs';
import { dispatchHomeViews } from './dispatch-home-views.mjs';
import { discoveryViews } from './discovery-views.mjs';
import { workdayViews } from './workday-views.mjs';
import { embeddedWorkdayView } from './embedded-workday.mjs';
import { exhibitViews } from './exhibit-views.mjs';
import { exhibitEvidenceView } from './exhibit-evidence.mjs';
import { storyboardViews } from './storyboard-views.mjs';
import { usageReviewViews } from './usage-review.mjs';
import { planReviewViews } from './plan-review.mjs';
import { dateDurationViews } from './date-duration-views.mjs';
import { artifactViews } from './artifact-views.mjs';
import { renderReviewViews } from './render-review-views.mjs';
import { editorialViews } from './editorial-views.mjs';
import { agentOperationsViews } from './agent-operations-views.mjs';
import { agentSetupViews } from './agent-setup-views.mjs';
import { serviceHealthViews } from './service-health-fixture.mjs';
import { runEvidenceViews } from './agent-run-evidence.mjs';
import { deviceDashboardViews } from './device-dashboard-fixture.mjs';

function detail(id) {
  const review = reviews[id];
  return `${review.title} (${id}), ${teams[review.team].label}; due ${review.due}; reviewer ${review.reviewer}.`;
}

const decisionViews = [
  {
    name: 'read_dispatch_decision',
    title: 'Dispatch decision brief',
    component: 'DecisionCard',
    description: 'Read the Harbor dispatch proposal and the question waiting on its reviewer.',
    input: 'none',
    sample: {},
    answer() {
      return {
        text: `${harborEvidence.title} (${harborEvidence.request}). ${harborEvidence.question} Local review pending.`,
        props: { summary: harborEvidence.title, question: harborEvidence.question, statusCopy: 'Local review pending', tone: 'neutral', decision: 'pending', execution: 'idle' },
      };
    },
  },
  {
    name: 'read_evidence_revision',
    title: 'Evidence revision',
    component: 'FactGrid',
    description: 'Read the request, source, exact revision and review boundary.',
    input: 'none',
    sample: {},
    answer() {
      const facts = [
        { id: 'request', term: 'Request', value: harborEvidence.request },
        { id: 'source', term: 'Source', value: harborEvidence.source },
        { id: 'base', term: 'Base revision', value: harborEvidence.baseRevision },
        { id: 'revision', term: 'Proposed revision', value: harborEvidence.revision },
        { id: 'scope', term: 'Evidence boundary', value: harborEvidence.boundary },
      ];
      return {
        text: facts.map(({ term, value }) => `${term}: ${value}`).join('\n'),
        props: { label: 'Dispatch proposal evidence', facts },
      };
    },
  },
  {
    name: 'compare_dispatch_change',
    title: 'Dispatch change comparison',
    component: 'DiffView',
    description: 'Compare the old and proposed hold labels on the route board.',
    input: 'none',
    sample: {},
    answer() {
      return {
        text: `Route board hold label. Before: ${harborEvidence.before}. After: ${harborEvidence.after}.`,
        props: { beforeLabel: 'Before', afterLabel: 'Proposed', beforeText: harborEvidence.before, afterText: harborEvidence.after, editable: false },
      };
    },
  },
  {
    name: 'read_evidence_verdict',
    title: 'Evidence verdict',
    component: 'StatusPill',
    description: 'Read how many desktop checks passed in the Harbor dispatch comparison.',
    input: 'none',
    sample: {},
    answer() {
      return {
        text: `${harborEvidence.verdict}. ${harborEvidence.boundary}`,
        props: { label: harborEvidence.verdict, tone: 'warning' },
      };
    },
  },
];

export const views = [
  ...decisionViews,
  ...dispatchToolViews,
  ...dispatchHomeViews,
  ...discoveryViews,
  ...workdayViews,
  embeddedWorkdayView,
  ...exhibitViews,
  exhibitEvidenceView,
  ...storyboardViews,
  ...usageReviewViews,
  ...planReviewViews,
  ...dateDurationViews,
  ...artifactViews,
  ...renderReviewViews,
  ...editorialViews,
  ...agentOperationsViews,
  ...agentSetupViews,
  ...serviceHealthViews,
  ...runEvidenceViews,
  ...deviceDashboardViews,
  {
    name: 'read_dispatch_workspace',
    title: 'Dispatch workspace summary',
    component: 'RecordHeader',
    description: 'See the active task and environment in the Harbor Dispatch workspace.',
    input: 'none',
    sample: {},
    answer() {
      const workspace = dispatchWorkspaces[0];
      const meta = `${workspace.title} · ${workspace.environment} · ${workspace.owner} · Saved view: Stage`;
      return {
        text: `${workspace.task}. ${meta}.`,
        props: { title: workspace.task, meta, headingLevel: '2' },
      };
    },
  },
  {
    name: 'browse_dispatch_projects',
    title: 'Dispatch repositories',
    component: 'TreeView',
    description: 'Browse the sample workspace and repository hierarchy.',
    input: 'none',
    sample: {},
    answer() {
      return {
        text: dispatchWorkspaces.map(workspace => [
          workspace.title,
          ...workspace.repos.map(repo => `  ${repo.label} · ${repo.decision ? 'Decision waiting' : 'Active'}`),
        ].join('\n')).join('\n'),
        props: { label: 'Dispatch repositories', nodes: dispatchProjects, expandedKeys: dispatchWorkspaces.map(item => item.id) },
      };
    },
  },
  {
    name: 'read_worktree_ownership',
    title: 'Worktree ownership',
    component: 'Banner',
    description: 'See the ref and current owner of the held ramp inspection worktree.',
    input: 'none',
    sample: {},
    answer() {
      const repo = dispatchWorkspaces[0].repos[0];
      const tree = repo.worktrees.find(item => item.state === 'Held');
      const message = `${tree.label} · ${repo.label} · ${worktreeDetails(tree)}`;
      return { text: message, props: { message, tone: 'warning' } };
    },
  },
  {
    name: 'show_backlog_summary',
    title: 'Backlog summary',
    component: 'StatTile',
    description: 'Show the current document review backlog for a team.',
    input: 'team',
    sample: { team: 'finance' },
    answer({ team }) {
      const { label, count } = teams[team];
      return {
        text: `${label} has ${count} documents awaiting review.`,
        props: { label: 'Awaiting review', value: count, caption: label, compactValue: true },
      };
    },
  },
  {
    name: 'list_next_reviews',
    title: 'Next reviews due',
    component: 'DataGrid',
    description: 'List the next document review due per team, optionally limited to one team.',
    input: 'optionalTeam',
    sample: {},
    answer({ team }) {
      const entries = Object.entries(reviews).filter(([, review]) => !team || review.team === team);
      return {
        text: ['Next reviews due', ...entries.map(([id]) => detail(id))].join('\n'),
        props: {
          label: 'Next reviews due',
          columns: [
            { key: 'document', label: 'Document' },
            { key: 'due', label: 'Due', kind: 'date', sortable: true },
            { key: 'reviewer', label: 'Reviewer' },
          ],
          rows: entries.map(([id, item]) => ({
            id, document: item.title, due: item.due, reviewer: item.reviewer,
          })),
          rowKey: 'id',
        },
      };
    },
  },
  {
    name: 'show_review_activity',
    title: 'Review activity',
    component: 'Timeline',
    description: 'Read the latest activity and assignment for a review packet.',
    input: 'review',
    sample: { review: 'cedar-guide' },
    answer({ review }) {
      const { title, reviewer, activity } = reviews[review];
      const entries = [
        { id: 'update', at: '2026-12-03T16:00:00Z', title: activity, actor: reviewer },
        { id: 'assigned', at: '2026-12-02T16:00:00Z', title: 'Review assigned', actor: reviewer },
      ];
      return {
        text: [detail(review), ...entries.map(item => `${item.at} — ${item.actor}: ${item.title}`)].join('\n'),
        props: { label: `Activity for ${title}`, entries },
      };
    },
  },
  {
    name: 'show_review_checklist',
    title: 'Review checklist',
    component: 'TaskList',
    description: 'See the remaining document checks for a review packet.',
    input: 'review',
    sample: { review: 'harbor-forecast' },
    answer({ review }) {
      const { title, checks, completed } = reviews[review];
      const statuses = ['completed', 'current', 'pending'];
      const tasks = checks.map((check, index) => ({
        id: String(index), title: check, status: statuses[Math.sign(index - completed) + 1],
      }));
      return {
        text: [detail(review), ...tasks.map(task => `${task.title}: ${task.status}`)].join('\n'),
        props: { label: `Checks for ${title}`, current: String(completed), tasks },
      };
    },
  },
  {
    name: 'show_packet_progress',
    title: 'Packet progress',
    component: 'Progress',
    description: 'Check how many required checks are complete for a review packet.',
    input: 'review',
    sample: { review: 'harbor-forecast' },
    answer({ review }) {
      const { title, checks, completed } = reviews[review];
      return {
        text: `${title}: ${completed} of ${checks.length} required checks complete.`,
        props: { label: `Checks complete for ${title}`, value: completed, max: checks.length, showValue: true },
      };
    },
  },
  {
    name: 'find_review_documents',
    title: 'Review document search',
    recipe: 'review-search',
    variant: 'results',
    description: 'Find upcoming review packets by a document name or packet ID.',
    input: 'query',
    sample: { query: 'Linden' },
    answer({ query }) {
      const term = query.toLowerCase();
      const found = Object.entries(reviews).filter(([id, { title }]) => `${id} ${title}`.toLowerCase().includes(term));
      const emptyNote = `No review packets matched “${query}”. Try part of a document name or packet ID.`;
      return {
        text: found.map(([id]) => detail(id)).join('\n') || emptyNote,
        props: {
          query,
          results: found.map(([id, { title, team, reviewer, due }]) => ({
            id, title, team: teams[team].label, due, reviewer,
          })),
        },
      };
    },
  },
  {
    name: 'show_review_sources',
    title: 'Review sources',
    component: 'SourceChips',
    description: 'Read the reference titles for a review packet.',
    input: 'review',
    sample: { review: 'linden-brief' },
    answer({ review }) {
      const { title, references } = reviews[review];
      return {
        text: `References for ${title}:\n${references.join('\n')}`,
        props: {
          label: `References for ${title}`,
          sources: references.map((label, index) => ({ id: String(index), kind: 'document', label })),
        },
      };
    },
  },
  {
    name: 'read_review_brief',
    title: 'Reviewer brief',
    component: 'StreamingText',
    description: 'Read the instructions for the reviewer of a document packet.',
    input: 'review',
    sample: { review: 'cedar-guide' },
    answer({ review }) {
      const { title, brief } = reviews[review];
      return {
        text: `${detail(review)}\n${brief}`,
        props: { label: `Reviewer brief for ${title}`, text: brief },
      };
    },
  },
];

export const reviewQueueView = {
  name: 'show_review_queue',
  recipe: 'review-queue',
  variant: 'narrow',
  title: 'Review queue',
  description: 'Show document review counts and switch teams in the narrow review queue.',
  sample: { team: 'operations', layout: 'narrow' },
  answer: ({ team }) => queueContent(team),
};

export function widgetFor(widgets, view) {
  if (view.widgetId) return widgets.find(widget => widget.id === view.widgetId && widget.component === view.component);
  const widget = widgets.find(widget => 'component' in view
    ? widget.component === view.component
    : widget.recipe === view.recipe && widget.variant === view.variant);
  if (!widget || !view.resourceId) return widget;
  return {
    ...widget, id: view.resourceId, file: view.resourceId + '.html', sourceFile: widget.file,
    resource: { ...widget.resource, uri: 'ui://aui/' + view.resourceId, name: view.title, description: view.description },
  };
}
