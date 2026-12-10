/**
 * The dojo's own designed states.
 *
 * The dojo is a build output, not a catalog entry, so `state-completeness.test.ts`
 * never looks at it. That is exactly why the copy is declared here and pushed
 * through the library's OWN validator (`assertStateCopy`,
 * `packages/core/src/states.ts:45`) in `states.test.ts` instead: a playground
 * that ships "something went wrong" while demonstrating components that may
 * not is the worst possible advertisement for the rule.
 *
 * Every panel declares all five required states plus `ready`. `states.ts:39`
 * rejects a vague error title and `:61` rejects an empty state with no action,
 * so each `empty` below names the thing a person can actually do next.
 */
import { REQUIRED_STATES, type StateCopy, type SurfaceState } from '@ahling_dev/agent-ui-core';

/** All six keys a panel's copy carries: the five required states plus `ready`. */
export type PanelStateCopy = Record<SurfaceState, StateCopy>;

/** Every panel id the dojo renders a state block for. */
export const DOJO_PANELS = ['scenarios', 'agUi', 'a2ui', 'mcpApps'] as const;
export type DojoPanel = (typeof DOJO_PANELS)[number];

/**
 * The scenario list's copy.
 *
 * `empty` is the state this surface spends most of its life in today: the
 * wave-1 fixture corpus was reverted out of tracking by `ad999e2` and the
 * index has not landed yet. "No scenarios published yet" is a real state of
 * this system, not a build failure, so it names the missing file and the
 * command that will make it appear.
 */
const SCENARIOS: PanelStateCopy = {
  loading: {
    title: 'Reading the scenario index',
    detail: 'Fetching the published list of protocol scenarios.',
  },
  streaming: {
    title: 'The scenario index is still arriving',
    detail: 'More scenarios may appear before the list settles.',
  },
  empty: {
    title: 'No scenarios have been published yet',
    detail:
      'The fixture corpus has not landed on this branch, so the index this page reads does not exist. ' +
      'Every tab below still runs from its built-in payload.',
    action: 'Pull the branch that publishes the scenario index, then rebuild with pnpm docs:dojo',
  },
  error: {
    title: 'The scenario index could not be read',
    detail: 'The file was served but is not the shape this page expects. Its own message is below.',
    action: 'Reload',
  },
  offline: {
    title: 'Showing the scenarios loaded before the connection dropped',
    detail: 'The list may be out of date until the connection returns.',
  },
  ready: { title: 'Scenarios' },
};

const AG_UI: PanelStateCopy = {
  loading: { title: 'Loading this run', detail: 'Reading the recorded event log.' },
  streaming: { title: 'Replaying this run', detail: 'Events are still being dispatched.' },
  empty: {
    title: 'No run loaded',
    detail: 'Nothing has been dispatched into the store yet.',
    action: 'Pick a scenario, or press Play on the built-in run',
  },
  error: {
    title: 'This run could not be replayed',
    detail: 'The event log was rejected before it reached the store. The reason is below.',
    action: 'Reload the event log',
  },
  offline: {
    title: 'Showing the run as it was received',
    detail: 'The transport reported a failure, so what is on screen may be incomplete.',
  },
  ready: { title: 'Agent run' },
};

const A2UI: PanelStateCopy = {
  loading: { title: 'Applying this payload', detail: 'Parsing it against the wire schema.' },
  streaming: { title: 'This surface is still being built', detail: 'More components are arriving.' },
  empty: {
    title: 'No payload to render',
    detail: 'The editor is empty, so there is no surface to build.',
    action: 'Paste an A2UI payload, or load one of the samples',
  },
  error: {
    title: 'This payload was rejected',
    detail: 'The runtime refused it. Every problem it reported is listed below, with its JSON path.',
    action: 'Fix the payload and apply it again',
  },
  offline: {
    title: 'Showing the surface as it was last built',
    detail: 'The connection dropped, so newer messages have not been applied.',
  },
  ready: { title: 'A2UI surface' },
};

const MCP_APPS: PanelStateCopy = {
  loading: { title: 'Fetching this widget', detail: 'Reading its document from the frames route.' },
  streaming: { title: 'This widget is still starting', detail: 'It has not reported ready yet.' },
  empty: {
    title: 'No widget selected',
    detail: 'Nothing has been handed to the host frame yet.',
    action: 'Choose a widget',
  },
  error: {
    title: 'This widget could not be framed',
    detail: 'Its document did not load, or the resource it declares was refused. The reason is below.',
    action: 'Reload the widget',
  },
  offline: {
    title: 'Showing this widget as it was last loaded',
    detail: 'The connection dropped, so what it shows may be out of date.',
  },
  ready: { title: 'Hosted app' },
};

export const DOJO_STATE_COPY: Readonly<Record<DojoPanel, PanelStateCopy>> = Object.freeze({
  scenarios: SCENARIOS,
  agUi: AG_UI,
  a2ui: A2UI,
  mcpApps: MCP_APPS,
});

/** Every required state has copy on every panel. Asserted, never assumed. */
export function missingStates(copy: PanelStateCopy): readonly SurfaceState[] {
  return REQUIRED_STATES.filter((state) => copy[state] === undefined);
}
