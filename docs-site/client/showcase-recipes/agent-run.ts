import { html, nothing, render } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import '../../../packages/core/dist/components/list-row/list-row.js';
import '../../../packages/core/dist/components/record-header/record-header.js';
import { SplitShellEntry } from '../../../packages/core/dist/components/split-shell/split-shell.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import '../../../packages/core/dist/components/tabs/tabs.js';
import { agentRun, boardEntries, nextBoardEntry } from '../../../examples/mcp-workspace/agent-operations-views.mjs';
import { eventText, focusControl } from './workspace-browser.ts';
import { mountOwnership } from './agent-run-ownership.ts';
import { evidenceRuns } from '../../../examples/mcp-workspace/agent-run-evidence.mjs';
import { mountRunRuntime } from './agent-run-runtime.ts';
import { prepareRun, readRunSetup } from './agent-setup-model.ts';

type Entry = Readonly<{
  id: string; kind: 'update' | 'decision'; title: string; at: string;
  author: string; summary: string; detail: string; link: string; linkLabel: string;
}>;

const firstEntries: readonly Entry[] = boardEntries;
const newEntry: Entry = nextBoardEntry;
const routeDecisionId: string = evidenceRuns[0].decision.id;
const tabs = [
  { id: 'all', label: 'All activity' },
  { id: 'update', label: 'Updates' },
  { id: 'decision', label: 'Decisions' },
] as const;
type Feed = (typeof tabs)[number]['id'];

const dateFormat = new Intl.DateTimeFormat('en-GB', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const eventTime = (instant: string) => dateFormat.format(new Date(instant)) + ' UTC';

function mountFeed(root: HTMLElement, openRunDecision?: (id: string) => Promise<void>) {
  let feed = firstEntries;
  let tab: Feed = 'all';
  let current = firstEntries[0];
  let detailOpen = false;
  let width = 318;
  let announced = '';
  let routeDecided = false;

  function show(entry: Entry) {
    current = entry;
    detailOpen = true;
    paint();
    focusControl(root, 'agent-entry-title');
  }

  async function back() {
    detailOpen = false;
    if (tab !== 'all' && current.kind !== tab) tab = 'all';
    paint();
    const row = root.querySelector('#entry-' + current.id);
    if (!row) return;
    await customElements.whenDefined('aui-list-row');
    row.shadowRoot?.querySelector<HTMLElement>('button')?.focus();
  }

  function pickTab(event: Event) {
    const next = tabs.find(item => item.id === eventText(event, 'id'));
    if (!next) return;
    tab = next.id;
    paint();
  }

  function nextUpdate() {
    if (feed.includes(newEntry)) return;
    feed = [newEntry, ...feed];
    announced = 'Photo revision confirmed. The entry you were reading is still selected.';
    paint();
  }

  function resize(event: Event) {
    const result = SplitShellEntry.events.Resized.detail.safeParse(event instanceof CustomEvent ? event.detail : undefined);
    if (!result.success) return;
    width = result.data.width;
    paint();
  }

  function decisionStatus(entry: Entry) {
    return entry.id === 'overnight-route' && routeDecided ? 'Decision recorded' : 'Awaiting decision';
  }

  function paint() {
    render(html`<div class="agent-board-head">
      <div><h2>Board feed</h2><p class="muted">${agentRun.channel}</p></div>
      <button aria-disabled=${feed.includes(newEntry)} @click=${nextUpdate}>${feed.includes(newEntry) ? 'Feed is up to date' : 'Load next update'}</button>
    </div>
    <p class="agent-board-feedback" role="status">${announced}</p>
    <aui-split-shell class="agent-feed" data-view=${detailOpen ? 'detail' : 'feed'} .primaryWidth=${width} .min=${280} .max=${390}
      .handleLabel=${"Resize Board feed"} @aui-split-shell-resized=${resize}>
      <section slot="primary" class="agent-feed-list" aria-label="Board items">
        <aui-tabs aria-label="Board feed type" .current=${tab}
          .tabs=${tabs.map(item => ({ ...item, badge: String(feed.filter(entry => item.id === 'all' || entry.kind === item.id).length) }))}
          @aui-tab-selected=${pickTab}>
        <ul>${repeat(feed.filter(entry => tab === 'all' || entry.kind === tab), entry => entry.id, entry => html`
          <li><aui-list-row id=${'entry-' + entry.id} row-title=${entry.title} time=${eventTime(entry.at)} datetime=${entry.at}
            snippet=${entry.id === 'overnight-route' && routeDecided ? 'Open the recorded decision and its evidence.' : entry.summary} meta=${entry.kind === 'decision' ? decisionStatus(entry) : entry.author} .selected=${entry.id === current.id}
            @aui-list-row-activated=${() => show(entry)}></aui-list-row></li>`)}</ul>
        </aui-tabs>
      </section>
      <section slot="secondary" class="agent-feed-detail" aria-labelledby="agent-entry-title">
        <button class="agent-feed-back" @click=${back}>Back to feed</button>
        <div class="agent-entry-meta"><time datetime=${current.at}>${eventTime(current.at)}</time><span>${current.author}</span></div>
        <h3 id="agent-entry-title" tabindex="-1">${current.title}</h3>
        ${current.kind === 'decision' ? html`<aui-status-pill tone=${routeDecided ? 'success' : 'warning'} label=${decisionStatus(current)}></aui-status-pill>` : nothing}
        <p>${current.id === 'overnight-route' && routeDecided ? 'The sample run has an answer. Open the recorded choice and its evidence.' : current.detail}</p>
        ${current.id === 'overnight-route' && openRunDecision
          ? html`<button class="runtime-open-decision" @click=${() => openRunDecision(routeDecisionId)}>
            ${routeDecided ? 'Open recorded decision' : 'Open decision in run review'}
          </button>`
          : html`<a href=${current.link} target="_blank" rel="noopener">${current.linkLabel} (new tab)</a>`}
      </section>
    </aui-split-shell>`, root);
  }

  paint();
  return (id: string) => {
    if (id !== routeDecisionId) return;
    routeDecided = true;
    paint();
  };
}

function incomingSetup() {
  if (new URLSearchParams(location.search).get('setup') !== 'latest') return nothing;
  const saved = readRunSetup();
  const setup = saved ? prepareRun(saved) : undefined;
  if (!setup || setup.kind !== 'ready') return html`<p class="setup-handoff">No setup is saved in this tab.</p>`;
  return html`<section class="setup-handoff" aria-labelledby="setup-transfer-title">
    <h2 id="setup-transfer-title">Sample run configuration</h2>
    <p>${setup.purpose.label} · ${setup.model.label} · ${setup.environment.label}</p>
    <p class="setup-instructions">${setup.instructions}</p>
    <p class="muted">Expected output · ${setup.purpose.output}</p>
  </section>`;
}

const root = document.getElementById('agent-run');
if (root) {
  render(html`${incomingSetup()}<div id="run-overview"></div><div id="run-runtime"></div><div id="run-feed"></div><div id="run-ownership"></div>`, root);
  const runtime = document.getElementById('run-runtime');
  let markFeedDecision: ((id: string) => void) | undefined;
  const runControls = runtime && mountRunRuntime(runtime, id => markFeedDecision?.(id));
  const overview = document.getElementById('run-overview');
  const feed = document.getElementById('run-feed');
  const ownership = document.getElementById('run-ownership');
  if (overview && feed && ownership) {
    mountOwnership(overview, ownership);
    markFeedDecision = mountFeed(feed, runControls?.openDecision);
  }
}
