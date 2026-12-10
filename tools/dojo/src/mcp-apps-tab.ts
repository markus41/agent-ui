/**
 * The MCP Apps tab: a real sandboxed `ui://` widget framed by L4's host element,
 * with a visible permission prompt and the CSP it actually runs under
 * (audit C item 3).
 *
 * ### Where the document comes from, and what that means for the header
 *
 * The documents ARE served from this build's own `frames/` directory, which the
 * deployed site mounts at `/catalog/dojo/frames/*`. This tab fetches one over
 * HTTP (same origin), turns it into a `ui://` resource with `createUiResource`,
 * and runs it through `createMcpAppHostPlan` — which is the seam that calls
 * `buildMcpAppCsp` and `buildIframeAllow`. Not one policy fragment is written
 * by hand here.
 *
 * `<aui-app-host>` frames the result with `srcdoc`
 * (`packages/core/src/components/app-host/app-host.ts:443`), which is the real
 * MCP Apps delivery shape: the resource arrives over the protocol as TEXT, has
 * no HTTP response of its own, and therefore carries its policy as the
 * `<meta http-equiv>` `withHostCsp` inserts. A consequence worth stating rather
 * than assuming: because there is no response for the framed document,
 * `X-Frame-Options` and `frame-ancestors` do not apply to it, so the header
 * carve-out on the frames route is not load-bearing for THIS path. The route is;
 * the header is not. That finding is in the PR body too.
 *
 * ### The permission prompt is the dojo's, and that is by design
 *
 * `app-host.ts` deliberately does not own consent — `consent-boundary.test.ts`
 * allows a consent control inside exactly one component's shadow root, and a
 * gate that disappears with an un-upgraded custom element is worse than no gate.
 * So the element emits `aui-app-capability-requested` and stops; the host
 * decides. The dojo IS the host here, so the prompt below lives in the dojo's
 * own light DOM and its answer comes back as a changed `allowed-capabilities`,
 * which is exactly the contract a real host implements.
 */
import {
  MCP_APP_CAPABILITY_SUMMARIES,
  buildIframeAllow,
  buildMcpAppCsp,
  buildSandboxTokens,
  createMcpAppHostPlan,
  createUiResource,
  parseCapabilityList,
  parseHostReport,
  type McpAppCapability,
} from '@ahling_dev/agent-ui-mcp-apps';
import { BUILTIN_WIDGETS, type BuiltinWidget } from './builtin.js';
import { EventLog, button, el, logEvents, safeJson, setText, surface } from './dom.js';
import type { FixtureExportInput } from './fixture-export.js';
import { stateBlock } from './honest-state.js';
import { heldState } from './simulation.js';
import { DOJO_STATE_COPY } from './states.js';
import type { DojoHost, DojoTab } from './tab.js';
import type { DojoShareState } from './share.js';

/** The host's grant list, which starts empty and only a person changes. */
type Grants = readonly McpAppCapability[];

export function createMcpAppsTab(host: DojoHost): DojoTab {
  const log = new EventLog();
  const block = stateBlock(DOJO_STATE_COPY.mcpApps);

  let widget: BuiltinWidget = BUILTIN_WIDGETS[0]!;
  let grants: Grants = [];
  let plan: ReturnType<typeof createMcpAppHostPlan> | undefined;
  let handshake: string[] = [];

  const appHost = surface('aui-app-host');
  const stageRoot = el('div', { className: 'stage stage-mcp', children: [appHost] });

  const prompts = el('div', { className: 'permission-prompts' });
  const policy = el('pre', { className: 'diagnostics' });
  const handshakeList = el('ol', { className: 'handshake' });

  const widgetSelect = el('select', { className: 'control-input' });
  widgetSelect.setAttribute('aria-label', 'Widget');
  for (const entry of BUILTIN_WIDGETS) {
    const option = el('option', { text: `${entry.name} — ${entry.summary}` });
    option.value = entry.id;
    widgetSelect.append(option);
  }
  widgetSelect.addEventListener('change', () => {
    const next = BUILTIN_WIDGETS.find((entry) => entry.id === widgetSelect.value);
    if (next !== undefined) void load(next);
  });

  const root = el('section', {
    className: 'panel',
    attrs: { id: 'panel-mcp-apps', role: 'tabpanel', 'aria-labelledby': 'tab-mcp-apps' },
    children: [
      el('header', {
        className: 'panel-head',
        children: [
          el('h2', { className: 'panel-title', text: 'MCP Apps host' }),
          el('p', {
            className: 'panel-lede',
            text:
              'The document is served from this site’s frames route, turned into a ui:// resource, and ' +
              'framed by <aui-app-host> under the CSP buildMcpAppCsp produced for it.',
          }),
          el('label', {
            className: 'control',
            children: [el('span', { className: 'control-label', text: 'Widget' }), widgetSelect],
          }),
        ],
      }),
      el('div', {
        className: 'split',
        children: [
          el('div', { className: 'split-column', children: [block.root, stageRoot] }),
          el('div', {
            className: 'split-column',
            children: [
              el('h3', { className: 'section-title', text: 'Capability negotiation' }),
              el('p', {
                className: 'note',
                text:
                  'The element never decides. It reports a request and denies until this host grants; ' +
                  'these controls are the host’s, in the dojo’s own light DOM.',
              }),
              prompts,
              el('h3', { className: 'section-title', text: 'Handshake' }),
              handshakeList,
              el('h3', { className: 'section-title', text: 'Policy the widget runs under' }),
              policy,
            ],
          }),
        ],
      }),
      el('details', {
        className: 'drawer',
        children: [el('summary', { text: 'Host event log' }), log.list],
      }),
    ],
  });

  function note(line: string): void {
    handshake = [...handshake, line].slice(-12);
    handshakeList.replaceChildren(
      ...handshake.map((entry) => el('li', { className: 'handshake-step', text: entry })),
    );
  }

  function renderPrompts(): void {
    const requested = parseCapabilityList(widget.requested);
    prompts.replaceChildren(
      ...(requested.length === 0
        ? [el('p', { className: 'note', text: 'This widget has asked for no access.' })]
        : requested.map((capability) => {
            const granted = grants.includes(capability);
            return el('div', {
              className: 'permission',
              attrs: { 'data-granted': String(granted) },
              children: [
                el('span', {
                  className: 'permission-summary',
                  text: `This app wants to ${MCP_APP_CAPABILITY_SUMMARIES[capability]}.`,
                }),
                button(
                  granted ? 'Revoke' : 'Grant',
                  () => {
                    grants = granted
                      ? grants.filter((entry) => entry !== capability)
                      : [...grants, capability];
                    appHost.allowedCapabilities = grants;
                    log.record('dojo:capability-decided', { capability, granted: !granted });
                    note(`host ${granted ? 'revoked' : 'granted'} ${capability}`);
                    renderPrompts();
                    // The policy block reports what is granted and what stays
                    // blocked, so it has to be redrawn with the decision — not
                    // only when the widget changes.
                    drawPolicy();
                    host.stateChanged();
                  },
                  { className: granted ? 'action' : 'action action-primary' },
                ),
              ],
            });
          })),
    );
  }

  /**
   * Fetches the served document and builds the host plan.
   *
   * `createUiResource` refuses anything that is not an HTML5 document, and
   * `createMcpAppHostPlan` refuses a mismatched uri or mime type, so a broken
   * frame fails HERE, with its own reason, rather than as a blank iframe.
   */
  async function load(next: BuiltinWidget): Promise<void> {
    widget = next;
    widgetSelect.value = next.id;
    grants = [];
    handshake = [];
    block.show('loading');
    appHost.resourceUri = next.uri;
    appHost.appName = next.name;
    appHost.appSource = 'the dojo’s own frames route';
    appHost.requestedCapabilities = next.requested;
    appHost.allowedCapabilities = grants;
    renderPrompts();

    try {
      const response = await fetch(next.file);
      if (!response.ok) throw new Error(`the frame document responded ${response.status}`);
      const text = await response.text();
      const { resource, content } = createUiResource({
        uri: next.uri,
        name: next.name,
        description: next.summary,
        text,
        // Declared by the resource, applied by the builders. The dojo never
        // writes a policy string; it only says what the app asked for.
        ...(next.id === 'capability' ? { permissions: { clipboardWrite: {} } } : {}),
        prefersBorder: true,
      });
      plan = createMcpAppHostPlan({ descriptor: resource, content });
      appHost.appDocument = plan.document;
      appHost.csp = resource._meta?.ui.csp;
      appHost.permissions = resource._meta?.ui.permissions;
      note(`host fetched ${next.file} and built a plan for ${plan.resourceUri}`);
      note('host framed the document with sandbox="' + plan.sandbox + '"');
      drawPolicy();
      block.hide();
    } catch (error) {
      plan = undefined;
      appHost.appDocument = '';
      block.show('error', { reasons: [`${next.file}: ${String(error)}`] });
      drawPolicy();
    }
    host.stateChanged();
  }

  function drawPolicy(): void {
    policy.textContent = safeJson(
      {
        resourceUri: plan?.resourceUri ?? widget.uri,
        // Built, never hand-written. Shown side by side with what the plan
        // carries so the two can be seen to agree.
        csp: plan?.csp ?? buildMcpAppCsp(),
        allow: plan?.allow ?? buildIframeAllow(),
        sandbox: plan?.sandbox ?? buildSandboxTokens(),
        granted: grants,
        blocked: parseCapabilityList(widget.requested).filter((entry) => !grants.includes(entry)),
      },
      2,
    );
  }

  /**
   * The app's own half of the handshake.
   *
   * `<aui-app-host>` authenticates a report by exact `MessageEvent.source`
   * identity and then acts on it, but it emits no event for `ready` — there is
   * nothing for a host to decide about an app that started. So the dojo reads
   * the same traffic on its own window, through the same total parser
   * (`parseHostReport`), purely to SHOW the exchange. It decides nothing here:
   * the element remains the thing that acts, and every decision below still
   * comes from the grant controls.
   */
  globalThis.window?.addEventListener('message', (event) => {
    const report = parseHostReport(event.data);
    if (report === null) return;
    log.record('mcp-app:report', report);
    if (report.kind === 'ready') note('app reported ready');
  });

  // Everything the element reports, recorded off the element itself.
  logEvents(
    appHost,
    [
      'aui-app-capability-requested',
      'aui-app-audit-recorded',
      'aui-app-load-failed',
      'aui-app-reload-requested',
      'aui-app-open-externally-requested',
    ],
    log,
  );
  appHost.addEventListener('aui-app-capability-requested', (event) => {
    const detail = (event as CustomEvent<{ readonly capability: string; readonly reason: string }>).detail;
    note(`app asked for ${detail.capability}: ${detail.reason}`);
    renderPrompts();
  });
  appHost.addEventListener('aui-app-load-failed', (event) => {
    const detail = (event as CustomEvent<{ readonly reason: string }>).detail;
    note(`host contained a failure: ${detail.reason}`);
    block.show('error', { reasons: [detail.reason], onAction: () => void load(widget) });
  });
  appHost.addEventListener('aui-app-reload-requested', () => void load(widget));

  void load(widget);

  return {
    id: 'mcp-apps',
    label: 'MCP Apps',
    root,
    stageRoot,
    refresh() {
      // The host element reads its own `state` prop, which defaults to `ready`
      // and is never undefined (`surface-element.ts:132`). A hold overrides it
      // the same way a projection's state is overridden on the other tabs; no
      // hold restores the default and lets the element's own `stateKind` decide.
      appHost.state = heldState('ready', host.simulation().hold);
      renderPrompts();
      drawPolicy();
    },
    share: () => ({ scenarioId: widget.id }),
    restore(state: DojoShareState) {
      const next = BUILTIN_WIDGETS.find((entry) => entry.id === state.scenarioId);
      if (next !== undefined && next.id !== widget.id) void load(next);
    },
    capture(capturedAt): FixtureExportInput {
      return {
        id: `mcp-app-${widget.id}`,
        label: widget.name,
        description: widget.summary,
        category: 'mcp-apps',
        payload: {
          uri: widget.uri,
          file: widget.file,
          requested: widget.requested,
          granted: grants,
        },
        terminalState: {
          csp: plan?.csp ?? buildMcpAppCsp(),
          allow: plan?.allow ?? buildIframeAllow(),
          sandbox: plan?.sandbox ?? buildSandboxTokens(),
          granted: grants,
          blocked: parseCapabilityList(widget.requested).filter((entry) => !grants.includes(entry)),
          handshake,
        },
        expectsFailure: widget.id === 'crashing',
        stage: host.stage(),
        simulation: host.simulation(),
        capturedAt,
        producedBy: host.producedBy,
      };
    },
  };
}
