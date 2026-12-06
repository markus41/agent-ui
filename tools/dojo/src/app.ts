/**
 * The dojo shell: one control bar, three protocol tabs, one scenario list.
 *
 * Audit C item 4 is the shape of this file: the stage-deck axes exist per
 * example on the docs site, and are promoted here to a persistent top-level bar
 * "so all three new protocol tabs inherit them, plus add locale/RTL (currently
 * absent anywhere in `runtime.js`)". The bar owns the stage; each tab exposes a
 * `stageRoot` the bar writes onto; nothing is stored in `localStorage`.
 *
 * All three tabs are constructed once, at start, and stay mounted. Switching a
 * tab toggles `hidden`, so a replay in progress on one tab is still in progress
 * when a person comes back to it — and so no part of this surface ever unmounts
 * a subtree to change what it shows.
 */
import { createAgUiTab } from './agui-tab.js';
import { createA2UITab } from './a2ui-tab.js';
import { createMcpAppsTab } from './mcp-apps-tab.js';
import {
  DEFAULT_STAGE,
  STAGE_CONTRASTS,
  STAGE_DENSITIES,
  STAGE_LOCALES,
  STAGE_MOTIONS,
  STAGE_PALETTES,
  STAGE_TEXT_SCALES,
  STAGE_THEMES,
  applyStage,
  readStage,
  resolveStageTheme,
  stageDirection,
  type StageSettings,
} from './stage.js';
import {
  DEFAULT_SIMULATION,
  SIMULATION_DELAYS,
  SIMULATION_HOLDS,
  readSimulation,
  type SimulationSettings,
} from './simulation.js';
import { buildFixtureExport, serializeFixtureExport } from './fixture-export.js';
import { SHARE_KEY, shareFragment, shareStateFromHash } from './share.js';
import { button, el, checkField, selectField, setText } from './dom.js';
import { stateBlock } from './honest-state.js';
import { DOJO_STATE_COPY } from './states.js';
import {
  SCENARIO_INDEX_REPO_PATHS,
  fetchScenarioIndex,
  publishedScenarioFile,
  type ScenarioIndex,
} from './scenario-source.js';
import type { DojoHost, DojoTab } from './tab.js';

/** Stamped by the build so every exported fixture names the surface that made it. */
declare const __DOJO_BUILD__: string;

export async function start(mount: HTMLElement): Promise<void> {
  let stage: StageSettings = DEFAULT_STAGE;
  let simulation: SimulationSettings = DEFAULT_SIMULATION;
  let scenarios: ScenarioIndex = { kind: 'absent', triedPaths: SCENARIO_INDEX_REPO_PATHS };

  const shared = shareStateFromHash(globalThis.location?.hash ?? '');
  if (shared !== null) {
    stage = readStage(shared.stage);
    simulation = readSimulation(shared.simulation);
  }

  /**
   * Whether the shell has finished building itself.
   *
   * A tab renders once during construction — that is the point, the surfaces
   * are created and bound before anything is dispatched — and its first render
   * calls `host.stateChanged()`. That callback reaches `updateShareLink`, which
   * reads `current` and `shareNote`, both of which are declared BELOW the tabs
   * that construct them. Without this flag the first render throws
   * `ReferenceError: Cannot access 'current' before initialization` and the page
   * is blank with one line in the console. Found by loading the built page, not
   * by reading it.
   */
  let mounted = false;

  const host: DojoHost = {
    stage: () => stage,
    simulation: () => simulation,
    scenarios: () => scenarios,
    scenarioFileUrl: publishedScenarioFile,
    producedBy: typeof __DOJO_BUILD__ === 'string' ? __DOJO_BUILD__ : 'tools/dojo',
    stateChanged: () => updateShareLink(),
  };

  const tabs: readonly DojoTab[] = [createAgUiTab(host), createA2UITab(host), createMcpAppsTab(host)];
  let current: DojoTab = tabs[0]!;

  // --- the shared control bar -------------------------------------------
  const themeReadout = el('span', { className: 'control-note' });
  const directionReadout = el('span', { className: 'control-note' });

  const theme = selectField(
    'Theme',
    STAGE_THEMES.map((value) => ({ value, label: value })),
    stage.theme,
    (next) => patchStage({ theme: readStage({ ...stage, theme: next }).theme }),
  );
  const density = selectField(
    'Density',
    STAGE_DENSITIES.map((value) => ({ value, label: value })),
    stage.density,
    (next) => patchStage({ density: readStage({ ...stage, density: next }).density }),
  );
  const textScale = selectField(
    'Text scale',
    STAGE_TEXT_SCALES.map((value) => ({ value, label: `${Math.round(value * 100)}%` })),
    stage.textScale,
    (next) => patchStage({ textScale: readStage({ ...stage, textScale: Number(next) }).textScale }),
  );
  const locale = selectField(
    'Locale',
    STAGE_LOCALES.map((value) => ({ value, label: value })),
    stage.locale,
    (next) => patchStage({ locale: readStage({ ...stage, locale: next }).locale }),
  );
  const palette = selectField(
    'Palette',
    STAGE_PALETTES.map((value) => ({ value, label: value === '' ? 'none' : value })),
    stage.palette,
    (next) => patchStage({ palette: readStage({ ...stage, palette: next }).palette }),
  );
  const motion = checkField('Reduced motion', stage.motion !== 'full', (checked) =>
    patchStage({ motion: checked ? 'reduced' : 'full' }),
  );
  const contrast = checkField('High contrast', stage.contrast === 'more', (checked) =>
    patchStage({ contrast: checked ? 'more' : 'normal' }),
  );

  const hold = selectField(
    'Hold state',
    SIMULATION_HOLDS.map((value) => ({ value, label: value })),
    simulation.hold,
    (next) => patchSimulation({ hold: readSimulation({ ...simulation, hold: next }).hold }),
  );
  const latency = selectField(
    'Step delay',
    SIMULATION_DELAYS.map((value) => ({ value, label: value === 0 ? 'none' : `${value} ms` })),
    simulation.delayMs,
    (next) => patchSimulation({ delayMs: Number(next) }),
  );

  const shareButton = button('Copy share link', () => void copyShareLink(), { className: 'action' });
  const shareNote = el('span', { className: 'control-note' });
  const exportButton = button('Export fixture', () => exportFixture(), {
    className: 'action action-primary',
  });
  const exportNote = el('span', { className: 'control-note' });

  const bar = el('div', {
    className: 'control-bar',
    attrs: { role: 'group', 'aria-label': 'Stage and simulation' },
    children: [
      el('div', {
        className: 'control-group',
        children: [
          el('span', { className: 'control-group-label', text: 'Stage' }),
          theme.field,
          themeReadout,
          density.field,
          textScale.field,
          locale.field,
          directionReadout,
          palette.field,
          motion.field,
          contrast.field,
        ],
      }),
      el('div', {
        className: 'control-group',
        children: [
          el('span', { className: 'control-group-label', text: 'Simulate' }),
          hold.field,
          latency.field,
        ],
      }),
      el('div', {
        className: 'control-group',
        children: [
          el('span', { className: 'control-group-label', text: 'Capture' }),
          shareButton,
          shareNote,
          exportButton,
          exportNote,
        ],
      }),
    ],
  });

  // --- the scenario list -------------------------------------------------
  const scenarioBlock = stateBlock(DOJO_STATE_COPY.scenarios);
  const scenarioList = el('ul', { className: 'scenario-list' });
  const scenarioNote = el('p', { className: 'note', attrs: { hidden: '' } });
  const scenarioSection = el('section', {
    className: 'scenarios',
    attrs: { 'aria-label': 'Published scenarios' },
    children: [
      el('h2', { className: 'panel-title', text: 'Scenarios' }),
      scenarioBlock.root,
      scenarioNote,
      scenarioList,
    ],
  });

  // --- the tab strip -----------------------------------------------------
  const tabButtons = tabs.map((tab) => {
    const node = button(tab.label, () => select(tab.id), {
      className: 'tab',
      attrs: { id: `tab-${tab.id}`, role: 'tab', 'aria-controls': `panel-${tab.id}` },
    });
    return { id: tab.id, node };
  });
  const tabStrip = el('div', {
    className: 'tab-strip',
    attrs: { role: 'tablist', 'aria-label': 'Protocol' },
    children: tabButtons.map((entry) => entry.node),
  });

  function select(id: string): void {
    const next = tabs.find((tab) => tab.id === id);
    if (next === undefined) return;
    current = next;
    for (const tab of tabs) tab.root.hidden = tab.id !== id;
    for (const entry of tabButtons) {
      entry.node.setAttribute('aria-selected', String(entry.id === id));
      entry.node.tabIndex = entry.id === id ? 0 : -1;
    }
    updateShareLink();
  }

  function patchStage(patch: Partial<StageSettings>): void {
    stage = { ...stage, ...patch };
    applyEverywhere();
  }

  function patchSimulation(patch: Partial<SimulationSettings>): void {
    simulation = { ...simulation, ...patch };
    applyEverywhere();
  }

  /**
   * Pushes the stage onto every tab's stage element and tells every tab to
   * re-project. Nothing is unmounted: `applyStage` writes attributes and custom
   * properties, and `refresh()` re-runs projections that assign only what
   * changed.
   */
  function applyEverywhere(): void {
    for (const tab of tabs) applyStage(tab.stageRoot, stage);
    setText(themeReadout, stage.theme === 'system' ? `system → ${resolveStageTheme('system')}` : '');
    setText(directionReadout, `dir=${stageDirection(stage)}`);
    for (const tab of tabs) tab.refresh();
    updateShareLink();
  }

  function shareState(): Parameters<typeof shareFragment>[0] {
    return { tab: current.id, stage, simulation, ...current.share() };
  }

  function updateShareLink(): void {
    if (!mounted) return;
    const result = shareFragment(shareState());
    setText(shareNote, result.ok ? '' : result.reason);
  }

  async function copyShareLink(): Promise<void> {
    const result = shareFragment(shareState());
    if (!result.ok) {
      setText(shareNote, result.reason);
      return;
    }
    const url = `${globalThis.location.origin}${globalThis.location.pathname}${result.fragment}`;
    globalThis.location.hash = `${SHARE_KEY}=${result.fragment.slice(SHARE_KEY.length + 2)}`;
    try {
      await navigator.clipboard.writeText(url);
      setText(shareNote, 'Link copied.');
    } catch {
      // Audit C item 7's cousin: say why, rather than relabelling a button and
      // leaving a person to guess. The URL bar now holds the link either way.
      setText(shareNote, 'The clipboard is blocked here — the link is in the address bar.');
    }
  }

  function exportFixture(): void {
    const input = current.capture(new Date().toISOString());
    if (input === undefined) {
      setText(exportNote, 'Nothing to export from this tab yet.');
      return;
    }
    const text = serializeFixtureExport(buildFixtureExport(input));
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = el('a');
    link.href = url;
    link.download = `${input.id}.dojo-fixture.json`;
    link.click();
    URL.revokeObjectURL(url);
    setText(exportNote, `Exported ${input.id}.`);
  }

  function drawScenarios(): void {
    if (scenarios.kind === 'absent') {
      scenarioList.replaceChildren();
      scenarioNote.hidden = false;
      setText(
        scenarioNote,
        `Looked for the index at: ${scenarios.triedPaths.join(', ')}. Every tab is running its ` +
          'built-in example instead, through the same real code path a published scenario will use.',
      );
      scenarioBlock.show('empty');
      return;
    }
    if (scenarios.kind === 'malformed') {
      scenarioList.replaceChildren();
      scenarioNote.hidden = true;
      scenarioBlock.show('error', { reasons: scenarios.problems });
      return;
    }
    scenarioBlock.hide();
    scenarioNote.hidden = scenarios.compatibilityAliases.length === 0 && scenarios.skipped.length === 0;
    setText(
      scenarioNote,
      [
        ...(scenarios.compatibilityAliases.length === 0
          ? []
          : [`Read through compatibility aliases: ${scenarios.compatibilityAliases.join('; ')}.`]),
        ...scenarios.skipped.map((line) => `Skipped ${line}.`),
      ].join(' '),
    );
    scenarioList.replaceChildren(
      ...scenarios.scenarios.map((scenario) =>
        el('li', {
          className: 'scenario',
          attrs: { 'data-category': scenario.category, 'data-expects-failure': String(scenario.expectsFailure) },
          children: [
            el('span', { className: 'scenario-label', text: scenario.label }),
            el('code', { className: 'scenario-category', text: scenario.category }),
            el('span', { className: 'scenario-description', text: scenario.description }),
            ...(scenario.expectsFailure
              ? [el('span', { className: 'scenario-flag', text: 'succeeds by failing' })]
              : []),
          ],
        }),
      ),
    );
  }

  mount.replaceChildren(
    el('header', {
      className: 'masthead',
      children: [
        el('h1', { className: 'masthead-title', text: 'Workbench dojo' }),
        el('p', {
          className: 'masthead-lede',
          text:
            'The protocol simulator: one stage, three protocols, every surface driven by the shipped ' +
            'store, runtime and host rather than a mock.',
        }),
      ],
    }),
    bar,
    scenarioSection,
    tabStrip,
    ...tabs.map((tab) => tab.root),
  );

  mounted = true;
  select(shared?.tab ?? tabs[0]!.id);
  if (shared !== null) {
    for (const tab of tabs) tab.restore(shared);
  }
  applyEverywhere();

  scenarioBlock.show('loading');
  scenarios = await fetchScenarioIndex((url) => fetch(url));
  drawScenarios();
  for (const tab of tabs) tab.refresh();
}
