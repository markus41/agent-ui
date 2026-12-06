import {
  workdayAttendees, workdaySlotMinutes, workdayStart, workdayTimeZone, workdayUnfiledEvidence,
} from './workday-views.mjs';
import {
  inboxMessages, workdayConnectionLabels, workdayConnectors, workdayDecisions,
  workdayOrders, workdayOwners, workdaySources, workdayStatusLabels,
} from './workday-fixtures.mjs';
import { westDockCues } from './discovery-capture.mjs';

export const workdayPanes = [
  { id: 'inbox', label: 'Inbox', website: '../operations/inbox/' },
  { id: 'work', label: 'Work', website: '../dispatch-work/' },
  { id: 'day', label: 'Day', website: '../dispatch-agenda/' },
  { id: 'agreements', label: 'Agreements', website: '../dispatch-agreements/' },
  { id: 'connections', label: 'Connections', website: '../dispatch-workday/#workday-connectors-title' },
  { id: 'filing', label: 'Filing', website: '../dispatch-filing/' },
];

const timeFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: workdayTimeZone, hour: 'numeric', minute: '2-digit',
});
const availabilityLabels = { oof: 'Outside working hours', busy: 'Busy', free: 'Free', tentative: 'Tentative' };

function availabilityRows() {
  return workdayAttendees.map(attendee => ({
    id: attendee.id, label: attendee.name, state: '9:00 a.m. to 5:00 p.m. Pacific',
    facts: attendee.availability.map((state, index) => [
      timeFormat.format(Date.parse(workdayStart) + index * workdaySlotMinutes * 60_000),
      availabilityLabels[state],
    ]),
  }));
}

function workRows() {
  return workdayOrders.map(({ source, task }) => {
    const board = workdaySources[source];
    const owner = workdayOwners.find(({ id }) => id === task.ownerId);
    return {
      id: task.id, label: task.title, state: source === 'relay' ? 'Status unavailable' : workdayStatusLabels[task.status],
      facts: [['Source', board.label], ['Account', board.account],
        ['Owner', source === 'relay' ? 'Unknown' : owner?.label ?? 'Unassigned'],
        ['Access in Dispatch', board.canEdit ? 'Edit or delete' : 'Read only']],
    };
  });
}

function agreementRows() {
  const states = { agreed: 'Agreed', proposed: 'Proposed', superseded: 'Superseded' };
  return workdayDecisions.map(decision => {
    const cue = westDockCues.find((_, index) => decision.source.id === 'dock-' + index);
    return {
      id: decision.id, label: decision.text, state: states[decision.status],
      facts: [['Recorded by', decision.decidedBy], ['Source', decision.source.label],
        ...(cue ? [['Transcript excerpt', cue.text]] : [])],
    };
  });
}

const panes = {
  inbox: {
    description: 'Read the Dispatch Inbox and find the messages waiting for a reply.',
    rows: inboxMessages.map(message => ({
      id: message.id, label: message.subject, state: message.folder,
      facts: [['From', message.sender], ['Received', message.time], ['Message', message.body]],
    })),
  },
  work: {
    description: 'Read work orders, their owners, and which boards support changes.',
    rows: workRows(),
  },
  day: {
    description: 'Check the West Dock handoff availability for Wednesday, December 9 in Pacific time.',
    rows: availabilityRows(),
  },
  agreements: {
    description: 'Read the West Dock decisions and their source evidence.',
    rows: agreementRows(),
  },
  connections: {
    description: 'Check access before using a connected system.',
    rows: workdayConnectors.map(connector => ({
      id: connector.id, label: connector.source, state: workdayConnectionLabels[connector.state],
      facts: [['Account', connector.account], ['Capability', connector.capability], ['Access', connector.reason]],
    })),
  },
  filing: {
    description: 'Inspect unfiled evidence and its suggested destination.',
    rows: workdayUnfiledEvidence.map(file => ({
      id: file.key, label: file.title, state: 'Unfiled',
      facts: [['File kind', 'Text document'], ['Suggested folder', file.detail.replace('Suggested: ', '')]],
    })),
  },
};

export function workdayPane(id) {
  const section = workdayPanes.find(pane => pane.id === id);
  if (!section) return;
  return { id, title: section.label, ...panes[id] };
}

export function workdayResponse({ pane = 'inbox' } = {}) {
  const view = workdayPane(pane);
  if (!view) return;
  const rows = view.rows.map(row => {
    const facts = row.facts.map(([term, value], index) => ({ id: 'fact-' + index, term, value }));
    return { ...row, facts };
  });
  const text = [view.title, view.description, ...rows.map(row => [
    row.label + ' · ' + row.state,
    ...row.facts.map(fact => fact.term + ': ' + fact.value),
  ].join('\n'))].join('\n\n');
  return { text, props: { ...view, rows } };
}

export const embeddedWorkdayView = {
  name: 'show_dispatch_embedded_workday', recipe: 'dispatch-workday', variant: 'six-panes',
  title: 'Dispatch workday', description: 'Open the Inbox, Work, Day, Agreements, Connections and Filing in one read-only app.',
  input: 'workday', sample: { pane: 'inbox' }, answer: workdayResponse,
};

export const workdayPaneTool = 'get_dispatch_workday_pane';
