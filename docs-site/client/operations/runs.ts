import { html, render } from 'lit';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import { TerminalOutput } from '../../../packages/core/dist/components/terminal-output/terminal-output.js';
import { failedRunOutput, runs, snapshot, type Run } from './run-fixtures.js';
import { backButton, focusDetail, mountPoint, restoreListFocus } from './view.js';

type RunStatus = Run['transition']['status'];
type LogView = { received: number; follow: boolean; notice: string; copyNotice: string };
const root = mountPoint();
const tones = {
  Queued: 'neutral',
  Started: 'info',
  Failed: 'danger',
  Stale: 'warning',
  Unknown: 'neutral',
};
const filters: readonly ('All' | RunStatus)[] = ['All', 'Queued', 'Started', 'Failed', 'Stale', 'Unknown'];
const logView: LogView = { received: 0, follow: true, notice: '', copyNotice: '' };
let filter: (typeof filters)[number] = 'All';
let selected: Run | undefined;
let detailOpen = false;

function time(clock: string) {
  return html`<time class="time" datetime=${`2026-12-04T${clock}Z`}>${clock} UTC</time>`;
}

function elapsed(start: string, end: string) {
  const seconds = (clock: string) => clock.split(':').reduce((total, part) => total * 60 + Number(part), 0);
  const difference = seconds(end) - seconds(start);
  const minutes = Math.floor(difference / 60);
  return minutes ? `${minutes}m ${difference % 60}s` : `${difference}s`;
}

function runSummary(run: Run) {
  const transition = run.transition;
  switch (transition.status) {
    case 'Queued': return html`Queued at ${time(transition.queuedAt)} · waiting ${elapsed(transition.queuedAt, snapshot)}`;
    case 'Started': return html`Started at ${time(transition.startedAt)} · running ${elapsed(transition.startedAt, snapshot)}`;
    case 'Failed': return html`Failed at ${time(transition.finishedAt)} · ran for ${elapsed(transition.startedAt, transition.finishedAt)}`;
    case 'Stale': return html`Last heartbeat at ${time(transition.heartbeatAt)} · ${elapsed(transition.heartbeatAt, snapshot)} ago`;
    case 'Unknown': return html`Checked at ${time(transition.checkedAt)} · elapsed time unavailable`;
  }
}

function setFilter(event: Event) {
  if (!(event.target instanceof HTMLSelectElement)) return;
  const value = event.target.value;
  const next = filters.find(option => option === value);
  if (!next) return;
  filter = next;
  detailOpen = false;
  draw();
}

function openRun(run: Run) {
  selected = run;
  detailOpen = true;
  logView.notice = '';
  logView.copyNotice = '';
  draw();
  focusDetail(root);
}

function returnToRuns() {
  if (!selected) return;
  detailOpen = false;
  draw();
  restoreListFocus(root, selected.id);
}

function runList() {
  const visible = runs.filter(run => filter === 'All' || run.transition.status === filter);
  return html`<section class="list-pane" aria-labelledby="run-list">
    <h2 id="run-list">Service board</h2>
    <p class="muted">Snapshot · 4 Dec 2026 · ${time(snapshot)}</p>
    <div class="toolbar">
      <label for="list-filter">Status</label>
      <select id="list-filter" .value=${filter} @change=${setFilter}>
        ${filters.map(option => html`<option value=${option} ?selected=${option === filter}>${option}</option>`)}
      </select>
      <span role="status" class="muted">${visible.length} of ${runs.length} runs</span>
    </div>
    <ul class="selection">${visible.map(run => html`<li>
      <button type="button" data-open=${run.id} aria-current=${selected?.id === run.id ? 'true' : 'false'} @click=${() => openRun(run)}>
        <span class="row-heading">
          <strong>${run.job}</strong>
          <aui-status-pill tone=${tones[run.transition.status]} label=${run.transition.status}></aui-status-pill>
        </span>
        <small>${run.service} · ${run.id}</small>
        <small>${runSummary(run)}</small>
      </button>
    </li>`)}</ul>
  </section>`;
}

function outputLines() {
  return [...failedRunOutput.initial, ...failedRunOutput.batches.slice(0, logView.received).flat()];
}

function terminalOutput() {
  const output = root.querySelector('aui-terminal-output');
  return output instanceof TerminalOutput ? output : undefined;
}

async function scrollToLine(number: number, focus = false) {
  const output = terminalOutput();
  if (!output) return;
  await output.updateComplete;
  output.revealLine(number, focus);
}

function revealLatest(focus = false) {
  void scrollToLine(failedRunOutput.firstLine + outputLines().length - 1, focus);
}

function revealFailure() {
  const index = outputLines().findIndex(line => line.failure);
  if (index >= 0) void scrollToLine(failedRunOutput.firstLine + index, true);
}

function toggleFollow() {
  logView.follow = !logView.follow;
  draw();
  if (logView.follow) revealLatest();
}

function receiveOutput() {
  if (logView.received >= failedRunOutput.batches.length) return;
  const wasFollowing = logView.follow && terminalOutput()?.isAtEnd();
  const lineCount = failedRunOutput.batches[logView.received]?.length ?? 0;
  logView.received += 1;
  logView.notice = `${lineCount} more lines loaded.`;
  draw();
  if (wasFollowing) revealLatest();
}

async function copyOutput() {
  const text = outputLines().map((line, index) => `${failedRunOutput.firstLine + index}  ${line.text}`).join('\n');
  try {
    await navigator.clipboard.writeText(text);
    logView.copyNotice = 'Loaded terminal output copied.';
  } catch {
    logView.copyNotice = 'Clipboard unavailable. Select and copy the terminal text directly.';
  }
  draw();
}

function terminal() {
  const lines = outputLines();
  const first = failedRunOutput.firstLine;
  const exhausted = logView.received >= failedRunOutput.batches.length;
  return html`<section class="section log-section" aria-labelledby="output-heading">
    <div class="log-heading">
      <div>
        <h3 id="output-heading">Terminal output</h3>
        <p id="log-range" class="muted">Lines ${first}–${first + lines.length - 1}${exhausted ? ' · all output loaded' : ''}</p>
      </div>
      <button class="log-text-button" type="button" @click=${copyOutput}>Copy output</button>
    </div>
    <p role="status" class="status">${logView.copyNotice}</p>
    <div class="toolbar log-navigation" role="group" aria-label="Navigate terminal output">
      <button class="log-text-button" type="button" @click=${revealFailure}>Jump to error</button>
      <button class="log-text-button" type="button" @click=${() => revealLatest(true)}>Return to latest</button>
    </div>
    <aui-terminal-output label="Terminal output lines" .firstLine=${first} .lines=${lines}></aui-terminal-output>
    <div class="toolbar log-stream" role="group" aria-label="Load terminal output">
      <button type="button" aria-disabled=${String(exhausted)} @click=${receiveOutput}>Load next output</button>
      <label class="log-follow"><input type="checkbox" .checked=${logView.follow} @change=${toggleFollow}> Follow output</label>
    </div>
    <p role="status" class="status">${logView.notice}</p>
  </section>`;
}

function detail(run: Run) {
  const transition = run.transition;
  return html`
    ${backButton('Back to runs', returnToRuns)}
    <div class="stack">
      <div class="row-heading">
        <h2 id="detail-heading" tabindex="-1">${run.job}</h2>
        <aui-status-pill tone=${tones[transition.status]} label=${transition.status}></aui-status-pill>
      </div>
      <p class="muted">${run.service} · ${run.id}</p>
      <p>${runSummary(run)}</p>
      ${transition.status === 'Failed' ? html`<dl class="facts">
        <div><dt>Started</dt><dd>${time(transition.startedAt)}</dd></div>
        <div><dt>Exit code</dt><dd>${transition.exit}</dd></div>
      </dl>` : ''}
    </div>
    ${run.id === failedRunOutput.runId ? terminal() : html`<p class="muted">Terminal output is unavailable for this run.</p>`}`;
}

function draw() {
  render(html`<div class="workspace" data-view=${detailOpen ? 'detail' : 'list'}>
    ${runList()}
    <section class="detail-pane" aria-label="Run details">
      ${selected && detailOpen ? detail(selected) : html`<p class="muted">Choose a run to inspect its reported status.</p>`}
    </section>
  </div>`, root);
}

draw();
