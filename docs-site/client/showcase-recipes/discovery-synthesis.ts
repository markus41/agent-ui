import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/action-card/action-card.js';
import '../../../packages/core/dist/components/dialog/dialog.js';
import { type Dialog } from '../../../packages/core/dist/components/dialog/dialog.js';
import { sampleInterviewId } from '../../../examples/mcp-workspace/discovery-outcomes.mjs';
import { interviewOffset, interviewSource, interviewTurns } from '../../../examples/mcp-workspace/discovery-session.mjs';
import { focusControl } from './workspace-browser.ts';

type Phase = 'idle' | 'queued' | 'working' | 'ready' | 'failed' | 'canceled';
const reports = {
  idle: { phase: 'offered', label: 'Review the exact interview sources before starting.' },
  queued: { phase: 'working', label: 'Synthesis queued.' },
  working: { phase: 'working', label: 'Reading the sample interview.' },
  ready: { phase: 'succeeded', label: 'Meeting outcomes are ready to review.' },
  failed: { phase: 'failed', label: 'Synthesis stopped. Transcript and notes are still available.' },
  canceled: { phase: 'declined', label: 'Synthesis canceled. Your transcript and notes are still available.' },
} as const;

type Job = { meetingId: string; controller: AbortController };

export function mountSynthesis(root: HTMLElement, present: () => void) {
  let phase: Phase = 'idle';
  let reviewing = false;
  let job: Job | undefined;

  function review(open: boolean) {
    reviewing = open;
    paint();
  }

  function apply(candidate: Job, next: Phase) {
    if (job !== candidate || candidate.meetingId !== sampleInterviewId || candidate.controller.signal.aborted) return;
    const focusResult = next === 'ready' && root.contains(document.activeElement);
    phase = next;
    paint();
    if (focusResult) focusControl(root, 'open-discovery-outcomes');
  }

  function start() {
    if (!reviewing || job) return;
    const pending = { meetingId: sampleInterviewId, controller: new AbortController() };
    job = pending;
    reviewing = false;
    apply(pending, 'queued');
    void run(pending);
    const dialog = root.querySelector<Dialog>('aui-dialog');
    void dialog?.updateComplete.then(() => {
      if (job === pending) focusControl(root, 'cancel-discovery-synthesis');
    });
  }

  async function run(pending: Job) {
    try {
      const { runSynthesis } = await import('./discovery-synthesis-job.ts');
      const exit = await runSynthesis(pending.controller.signal, next => apply(pending, next));
      if (exit._tag === 'Failure') apply(pending, 'failed');
    } catch {
      apply(pending, 'failed');
    } finally {
      if (job === pending) job = undefined;
    }
  }

  function stop(next: 'failed' | 'canceled') {
    if (!job) return;
    job.controller.abort();
    job = undefined;
    phase = next;
    paint();
    focusControl(root, 'review-discovery-synthesis');
  }

  function controls() {
    if (phase === 'queued' || phase === 'working') return html`
      <button type="button" id="cancel-discovery-synthesis" @click=${() => stop('canceled')}>Cancel synthesis</button>
      ${phase === 'working' ? html`<button type="button" @click=${() => stop('failed')}>Simulate failure</button>` : nothing}`;
    if (phase === 'ready') return html`<button class="primary" type="button" id="open-discovery-outcomes" @click=${present}>Open meeting outcomes</button>`;
    return html`<button class="primary" id="review-discovery-synthesis" type="button" @click=${() => review(true)}>
      ${phase === 'idle' ? 'Review synthesis sources' : 'Review and retry'}
    </button>`;
  }

  function paint() {
    const report = reports[phase];
    render(html`
      <aui-action-card class="discovery-synthesis-card" .phase=${report.phase} summary="Synthesize the returns interview">
        <p role="status">${report.label}</p>
        ${phase === 'idle' ? html`<div class="discovery-capture-actions" slot="actions">${controls()}</div>` : nothing}
      </aui-action-card>
      ${phase === 'idle' ? nothing : html`<div class="discovery-capture-actions discovery-synthesis-controls">${controls()}</div>`}
      <aui-dialog .open=${reviewing} heading="Review synthesis sources" .initialFocusId=${'synthesis-source-heading'}
        dismissible @aui-dialog-dismissed=${() => review(false)}>
        <div class="discovery-source-review">
          <h3 id="synthesis-source-heading" tabindex="-1">${interviewSource}</h3>
          <p>The scripted job uses these four turns. Imported files and operator notes stay separate.</p>
          <ol tabindex="0" aria-label="Transcript turns used in synthesis">
            ${interviewTurns.map(turn => html`<li><strong>${interviewOffset(turn.start)} · ${turn.speaker}</strong><p>${turn.text}</p></li>`)}
          </ol>
        </div>
        <div class="discovery-capture-actions" slot="actions">
          <button id="start-discovery-synthesis" type="button" class="primary" @click=${start}>Start sample synthesis</button>
          <button type="button" @click=${() => review(false)}>Back to interview</button>
        </div>
      </aui-dialog>`, root);
  }

  window.addEventListener('pagehide', () => {
    if (!job) return;
    job.controller.abort();
    job = undefined;
    phase = 'canceled';
    paint();
  });
  paint();
}
