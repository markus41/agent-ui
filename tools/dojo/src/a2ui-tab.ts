/**
 * The A2UI tab: paste a payload, validate it live against the runtime's own
 * schema, render the result through the catalog (audit C item 1).
 *
 * The validation is `parseA2UIMessage` (`packages/a2ui/src/protocol.ts:317`) —
 * the same function the shipped hosts call, reporting the same JSON-pointer
 * paths. The rendering is `createA2UIRuntime` (`runtime.ts:2193`) over
 * `toA2UICatalog(getCatalog())`, which is exactly how the shipped Effect host
 * builds its runtime (`packages/a2ui/src/browser/runtime.ts:128-131`). No schema
 * is restated here and no component list is hand-written: `getCatalog()` sees
 * whatever the bundle registered.
 *
 * ### Incremental, like the AG-UI tab
 *
 * Applying a payload calls lit-html's `render(...)` into the SAME container
 * every time. lit-html patches its own template parts in place; it does not
 * rebuild the tree. The container is created once, at construction, and this
 * file never calls `replaceChildren` on it.
 *
 * ### A malformed payload is the SCENARIO's failure, not the harness's
 *
 * When a message is refused, the last successfully rendered surface stays on
 * screen and the refusal is reported beside it with each problem's own path and
 * message. The panel's `error` copy says the payload was rejected and points at
 * the list — never "something went wrong", and never a blank stage that a person
 * would reasonably read as the dojo having broken.
 */
import { CATALOG_ID, getCatalog } from '@ahling_dev/agent-ui-core';
import {
  SUPPORTED_A2UI_PROTOCOL_VERSIONS,
  createA2UIRuntime,
  parseA2UIMessage,
  toA2UICatalog,
  type A2UIRuntime,
} from '@ahling_dev/agent-ui-a2ui';
import { render } from 'lit';
import { BUILTIN_A2UI_PAYLOAD } from './builtin.js';
import { EventLog, button, el, safeJson, setText } from './dom.js';
import type { FixtureExportInput } from './fixture-export.js';
import { stateBlock } from './honest-state.js';
import { malformedA2UIMessage } from './simulation.js';
import { DOJO_STATE_COPY } from './states.js';
import type { DojoHost, DojoTab } from './tab.js';
import type { DojoShareState } from './share.js';

const SURFACE_ID = 'dojo-surface';

/** Every protocol version the package supports; see `newRuntime` for the opt-in policy. */
const ACCEPTED_VERSIONS = [...SUPPORTED_A2UI_PROTOCOL_VERSIONS];
const BUILTIN_ID = 'built-in-a2ui-approval';

type ApplyReport = {
  readonly accepted: number;
  readonly total: number;
  readonly problems: readonly string[];
};

/** Every message in an editor's text, whichever of the two shapes it holds. */
function messagesFrom(text: string): { readonly messages: readonly unknown[] } | { readonly error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { error: `the editor does not hold valid JSON: ${String(error)}` };
  }
  return { messages: Array.isArray(parsed) ? parsed : [parsed] };
}

export function createA2UITab(host: DojoHost): DojoTab {
  const log = new EventLog();
  const block = stateBlock(DOJO_STATE_COPY.a2ui);

  let runtime: A2UIRuntime = newRuntime();
  let sourceId = BUILTIN_ID;
  let sourceLabel = 'Built-in payload: approval surface';
  let lastReport: ApplyReport = { accepted: 0, total: 0, problems: [] };
  let debounce: ReturnType<typeof setTimeout> | undefined;

  function newRuntime(): A2UIRuntime {
    return createA2UIRuntime({
      catalogId: CATALOG_ID,
      catalog: toA2UICatalog(getCatalog()),
      // Every version the package supports, not just the production line.
      // `v1.0` is deliberately opt-in (`protocol.ts:4-5`) and a host that has
      // not opted in gets `/version: unsupported protocol version v1.0` — which
      // is correct for a host and wrong for a simulator, whose whole job is to
      // let a person paste any supported payload and see what happens. The
      // panel says which versions are accepted, so the opt-in is visible rather
      // than silently widened.
      acceptedVersions: ACCEPTED_VERSIONS,
      // The only executable host capabilities a payload can reach. Named, and
      // therefore auditable: the runtime refuses anything not on this map.
      actions: {
        approve: async (action) => {
          log.record('a2ui:action', { name: action.action.name, surfaceId: action.action.surfaceId });
          return undefined;
        },
        decline: async (action) => {
          log.record('a2ui:action', { name: action.action.name, surfaceId: action.action.surfaceId });
          return undefined;
        },
      },
      actionPolicy: (action) => action.action.surfaceId === SURFACE_ID,
      maxSurfaces: 4,
    });
  }

  // Created once. `render()` patches into it; nothing replaces its children.
  const stageRoot = el('div', { className: 'stage stage-a2ui' });

  const editor = el('textarea', { className: 'payload-editor' });
  editor.spellcheck = false;
  editor.setAttribute('aria-label', 'A2UI payload');
  editor.value = `${JSON.stringify(BUILTIN_A2UI_PAYLOAD, null, 2)}\n`;
  editor.addEventListener('input', () => {
    if (debounce !== undefined) clearTimeout(debounce);
    // Validation is live but not per-keystroke: a half-typed payload is
    // always invalid, and reporting that on every character is noise, not
    // feedback.
    debounce = setTimeout(() => apply(), 250);
  });

  const validation = el('ul', { className: 'validation' });
  const summary = el('p', { className: 'validation-summary' });
  const diagnostics = el('pre', { className: 'diagnostics' });

  const sourceSelect = el('select', { className: 'control-input' });
  sourceSelect.setAttribute('aria-label', 'Payload');
  sourceSelect.addEventListener('change', () => void loadSource(sourceSelect.value));

  const root = el('section', {
    className: 'panel',
    attrs: { id: 'panel-a2ui', role: 'tabpanel', 'aria-labelledby': 'tab-a2ui' },
    children: [
      el('header', {
        className: 'panel-head',
        children: [
          el('h2', { className: 'panel-title', text: 'A2UI payload' }),
          el('p', {
            className: 'panel-lede',
            text:
              'Every message is parsed by parseA2UIMessage and applied to a real A2UI runtime over the ' +
              `registered catalog, accepting ${ACCEPTED_VERSIONS.join(', ')}. A refusal is the payload’s, ` +
              'and the surface built so far stays up.',
          }),
          el('label', {
            className: 'control',
            children: [el('span', { className: 'control-label', text: 'Payload' }), sourceSelect],
          }),
        ],
      }),
      el('div', {
        className: 'split',
        children: [
          el('div', {
            className: 'split-column',
            children: [
              editor,
              el('div', {
                className: 'inject-bar',
                children: [
                  button('Apply', () => apply(), { className: 'action action-primary' }),
                  button('Clear', () => {
                    editor.value = '[]';
                    runtime = newRuntime();
                    apply();
                  }),
                  button('Inject malformed message', () => {
                    const parsed = messagesFrom(editor.value);
                    const existing = 'messages' in parsed ? [...parsed.messages] : [];
                    editor.value = `${JSON.stringify([...existing, malformedA2UIMessage()], null, 2)}\n`;
                    apply();
                  }),
                ],
              }),
              summary,
              validation,
            ],
          }),
          el('div', { className: 'split-column', children: [block.root, stageRoot] }),
        ],
      }),
      el('details', {
        className: 'drawer',
        children: [el('summary', { text: 'Runtime diagnostics and action log' }), diagnostics, log.list],
      }),
    ],
  });

  /**
   * Parses, applies and draws.
   *
   * Messages are applied in order and a refusal does not stop the ones after
   * it: an agent sends a stream, and one bad frame in the middle is exactly the
   * case the surface has to survive.
   */
  function apply(): void {
    const parsed = messagesFrom(editor.value);
    if ('error' in parsed) {
      lastReport = { accepted: 0, total: 0, problems: [parsed.error] };
      draw();
      return;
    }
    if (parsed.messages.length === 0) {
      lastReport = { accepted: 0, total: 0, problems: [] };
      draw();
      return;
    }

    /**
     * The editor holds the WHOLE message stream, so applying it means replaying
     * it from nothing into a fresh runtime rather than appending to the last
     * one.
     *
     * Not a preference: a surface id is unique for a runtime's lifetime, so
     * re-applying an edited payload against the same runtime answers
     * `SURFACE_EXISTS — surface ID was already used during this runtime lifetime`
     * on the second Apply and every one after it. A live editor whose second
     * keystroke breaks it is not a live editor.
     *
     * The fresh runtime is staged and only swapped in once something was
     * accepted, which is what keeps the promise in this file's header: a payload
     * refused in full leaves the last surface that worked on screen, beside the
     * reasons it was refused.
     */
    const staged = newRuntime();
    const problems: string[] = [];
    let accepted = 0;
    for (const [position, message] of parsed.messages.entries()) {
      const result = parseA2UIMessage(message, ACCEPTED_VERSIONS);
      if (!result.success) {
        for (const problem of result.problems) {
          problems.push(`message ${position} ${problem.path}: ${problem.message}`);
        }
        continue;
      }
      const applied = staged.apply(message);
      if (applied.ok) {
        accepted += 1;
        continue;
      }
      for (const error of applied.errors) {
        problems.push(`message ${position} ${error.path}: ${error.code} — ${error.message}`);
      }
    }
    if (accepted > 0) runtime = staged;
    lastReport = { accepted, total: parsed.messages.length, problems };
    draw();
  }

  function draw(): void {
    // lit-html patches this container in place. The tree is never rebuilt.
    render(runtime.renderSurface(SURFACE_ID), stageRoot);

    const snapshot = runtime.getSnapshot();
    const surfaceSnapshot = snapshot.surfaces.find((candidate) => candidate.id === SURFACE_ID);
    setText(
      summary,
      lastReport.total === 0
        ? 'Nothing applied yet.'
        : `${lastReport.accepted} of ${lastReport.total} message(s) accepted, revision ${snapshot.revision}.`,
    );
    validation.replaceChildren(
      ...lastReport.problems.map((problem) => el('li', { className: 'validation-problem', text: problem })),
    );
    validation.hidden = lastReport.problems.length === 0;

    if (lastReport.total === 0) block.show('empty');
    else if (surfaceSnapshot === undefined || lastReport.accepted === 0) {
      block.show('error', { reasons: lastReport.problems });
    } else block.hide();

    diagnostics.textContent = safeJson(
      {
        revision: snapshot.revision,
        surfaces: snapshot.surfaces.map((entry) => ({
          id: entry.id,
          nodes: entry.nodes.length,
          errors: entry.errors.length,
        })),
        accepted: lastReport.accepted,
        refused: lastReport.total - lastReport.accepted,
      },
      2,
    );
    host.stateChanged();
  }

  async function loadSource(id: string): Promise<void> {
    sourceId = id;
    if (id === BUILTIN_ID) {
      sourceLabel = 'Built-in payload: approval surface';
      editor.value = `${JSON.stringify(BUILTIN_A2UI_PAYLOAD, null, 2)}\n`;
      apply();
      return;
    }
    const index = host.scenarios();
    const scenario =
      index.kind === 'published' ? index.scenarios.find((entry) => entry.id === id) : undefined;
    const file = scenario?.files[0];
    if (scenario === undefined || file === undefined) {
      block.show('error', { reasons: [`No file is published for scenario "${id}".`] });
      return;
    }
    sourceLabel = scenario.label;
    block.show('loading');
    try {
      const response = await fetch(host.scenarioFileUrl(file));
      if (!response.ok) throw new Error(`the fixture responded ${response.status}`);
      const document_ = (await response.json()) as { readonly messages?: unknown };
      editor.value = `${JSON.stringify(document_.messages ?? document_, null, 2)}\n`;
      apply();
    } catch (error) {
      block.show('error', { reasons: [`${file}: ${String(error)}`] });
    }
  }

  function refreshSources(): void {
    const index = host.scenarios();
    const published =
      index.kind === 'published' ? index.scenarios.filter((entry) => entry.category === 'a2ui') : [];
    sourceSelect.replaceChildren(
      ...[
        { value: BUILTIN_ID, label: 'Built-in payload: approval surface' },
        ...published.map((entry) => ({ value: entry.id, label: `${entry.label} (published)` })),
      ].map((option) => {
        const node = el('option', { text: option.label });
        node.value = option.value;
        return node;
      }),
    );
    sourceSelect.value = sourceId;
  }

  refreshSources();
  apply();

  return {
    id: 'a2ui',
    label: 'A2UI',
    root,
    stageRoot,
    refresh() {
      refreshSources();
      // The stage changed, not the payload: re-render the same runtime state so
      // the catalog components pick up the new tokens. lit-html patches; it
      // does not remount.
      draw();
    },
    share: () => ({ scenarioId: sourceId, payload: editor.value }),
    restore(state: DojoShareState) {
      if (typeof state.payload === 'string') {
        editor.value = state.payload;
        apply();
        return;
      }
      if (state.scenarioId !== undefined && state.scenarioId !== sourceId) void loadSource(state.scenarioId);
    },
    capture(capturedAt): FixtureExportInput | undefined {
      const parsed = messagesFrom(editor.value);
      if ('error' in parsed) return undefined;
      const snapshot = runtime.getSnapshot();
      return {
        id: sourceId,
        label: sourceLabel,
        description: `${lastReport.accepted} of ${lastReport.total} message(s) accepted.`,
        category: 'a2ui',
        payload: parsed.messages,
        terminalState: {
          revision: snapshot.revision,
          accepted: lastReport.accepted,
          refused: lastReport.total - lastReport.accepted,
          problems: lastReport.problems,
        },
        expectsFailure: lastReport.problems.length > 0,
        stage: host.stage(),
        simulation: host.simulation(),
        capturedAt,
        producedBy: host.producedBy,
      };
    },
  };
}
