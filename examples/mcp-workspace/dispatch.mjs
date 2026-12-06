import { harborEvidence } from './reviews.mjs';

/** @typedef {{ id: string, label: string, ref: string, state: 'Clean'|'Dirty'|'Archived'|'Held', owner: string }} Worktree */
/** @typedef {{ id: string, label: string, activity: string, decision: string|null, worktrees: [Worktree, ...Worktree[]], commits: Array<{ revision: string, title: string, author: string, date: string }> }} Repository */
/** @typedef {{ id: string, title: string, owner: string, environment: string, task: string, savedPane: 'stage'|'evidence', repos: [Repository, ...Repository[]] }} Workspace */

/** @type {[Workspace, Workspace]} */
export const dispatchWorkspaces = [
  {
    id: 'harbor', title: 'Harbor Dispatch', owner: 'Mina Cole', environment: 'Local preview',
    task: 'Review the overnight dispatch handoff', savedPane: 'stage',
    repos: [
      {
        id: 'dispatch-console', label: 'dispatch-console', activity: 'The overnight dispatch draft is ready for review.',
        decision: 'Decide whether to keep the west ramp on hold.',
        worktrees: [
          { id: 'dispatch-main', label: 'Dispatch main', ref: 'main', state: 'Clean', owner: 'Unassigned' },
          { id: 'dispatch-handoff', label: 'Overnight handoff', ref: 'changes/overnight-handoff', state: 'Dirty', owner: 'Mina Cole' },
          { id: 'dispatch-ramp', label: 'Ramp inspection', ref: 'changes/ramp-inspection', state: 'Held', owner: 'Dev Shah' },
          { id: 'dispatch-winter', label: 'Winter rehearsal', ref: 'archive/winter-rehearsal', state: 'Archived', owner: 'Unassigned' },
        ],
        commits: [
          { revision: harborEvidence.revision, title: 'Show the hold label on the route board', author: 'Mina Cole', date: '2026-12-03' },
          { revision: harborEvidence.baseRevision, title: 'Keep departure details in dispatch order', author: 'Dev Shah', date: '2026-12-02' },
        ],
      },
      {
        id: 'dock-notes', label: 'dock-notes', activity: 'Morgan updated the contact sheet for the next shift.',
        decision: null,
        worktrees: [
          { id: 'notes-main', label: 'Dock notes main', ref: 'main', state: 'Clean', owner: 'Unassigned' },
          { id: 'notes-draft', label: 'Contact sheet draft', ref: 'changes/contact-sheet', state: 'Dirty', owner: 'Morgan Ellis' },
        ],
        commits: [{ revision: '58a14fd', title: 'Update the west dock contact sheet', author: 'Morgan Ellis', date: '2026-12-03' }],
      },
    ],
  },
  {
    id: 'north', title: 'North Gate Operations', owner: 'Inez Park', environment: 'Review sandbox',
    task: 'Check the receiving plan for the north gate', savedPane: 'evidence',
    repos: [{
      id: 'receiving-plan', label: 'receiving-plan', activity: 'Casey updated the receiving window to 15:42.',
      decision: null,
      worktrees: [
        { id: 'receiving-main', label: 'Receiving plan main', ref: 'main', state: 'Clean', owner: 'Unassigned' },
        { id: 'receiving-schedule', label: 'Receiving schedule', ref: 'changes/receiving-schedule', state: 'Dirty', owner: 'Inez Park' },
      ],
      commits: [{ revision: 'f318c62', title: 'Move receiving to the covered bay', author: 'Inez Park', date: '2026-12-04' }],
    }],
  },
];

export function worktreeDetails(worktree) {
  return `${worktree.ref} · ${worktree.state} · ${worktree.owner}`;
}

export const dispatchProjects = dispatchWorkspaces.flatMap(workspace => [
  { key: workspace.id, label: workspace.title, kind: 'folder' },
  ...workspace.repos.map(repo => ({
    key: repo.id, label: repo.label, parentKey: workspace.id, kind: 'library',
    detail: repo.decision ? 'Decision waiting' : 'Active',
  })),
]);
