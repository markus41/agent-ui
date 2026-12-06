/**
 * What a tab is, and what the shell gives it.
 *
 * One interface, three implementations. The shell owns the stage, the
 * simulation knob and the scenario list; a tab owns one protocol and nothing
 * else, which is what lets the control bar be genuinely shared rather than
 * three bars that look alike.
 */
import type { FixtureExportInput } from './fixture-export.js';
import type { ScenarioIndex } from './scenario-source.js';
import type { DojoShareState } from './share.js';
import type { SimulationSettings } from './simulation.js';
import type { StageSettings } from './stage.js';

export type DojoHost = {
  readonly stage: () => StageSettings;
  readonly simulation: () => SimulationSettings;
  readonly scenarios: () => ScenarioIndex;
  /** Where a published scenario's files are served from, relative to this page. */
  readonly scenarioFileUrl: (repoRelativePath: string) => string;
  /** The dojo build's identity, recorded into every exported fixture. */
  readonly producedBy: string;
  /** Called whenever a tab's own state changed enough that the share link is stale. */
  readonly stateChanged: () => void;
};

export type DojoTab = {
  readonly id: string;
  readonly label: string;
  readonly root: HTMLElement;
  /**
   * The element the stage is written onto. Always inside `root`, never `root`
   * itself, so the tab's own chrome keeps the page's stage while the example
   * takes the stage under test.
   */
  readonly stageRoot: HTMLElement;
  /** The stage or the simulation knob changed. Must not remount anything. */
  readonly refresh: () => void;
  /** Everything this tab contributes to a share link. */
  readonly share: () => Pick<DojoShareState, 'scenarioId' | 'payload'>;
  /** Restores what `share()` produced. */
  readonly restore: (state: DojoShareState) => void;
  /**
   * The current state as an exportable fixture, or `undefined` when there is
   * nothing to export. The terminal state must be CAPTURED from the real store
   * or runtime, never composed.
   */
  readonly capture: (capturedAt: string) => FixtureExportInput | undefined;
};
