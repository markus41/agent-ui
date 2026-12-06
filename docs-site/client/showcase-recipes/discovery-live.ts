import { html, render } from 'lit';
import '../../../packages/core/dist/components/split-shell/split-shell.js';
import type { TranscriptViewer } from '../../../packages/core/dist/components/transcript-viewer/transcript-viewer.js';
import { interviewDuration, interviewTurns } from '../../../examples/mcp-workspace/discovery-session.mjs';
import { liveMentions, liveQuestions, liveTranscript } from './discovery-live-panels.ts';
import { type Capture, liveRuntime } from './discovery-live-runtime.ts';
import { focusControl } from './workspace-browser.ts';
import { mountEnrollment } from './discovery-enrollment.ts';
import { mountInputs } from './discovery-inputs.ts';
import { mountNotepad } from './discovery-notepad.ts';
import { mountOutcomes } from './discovery-outcomes.ts';

const passages = interviewTurns.map((_, index) => interviewTurns.slice(0, index + 1));
const beforeCapture: typeof interviewTurns = [];

function mount(root: HTMLElement) {
  let capture: Capture = 'ready';
  let elapsed = 0;
  let timer: number | undefined;
  let width = 260;
  let compact = false;
  let question = 'question-1';
  let viewed = '';

  function transition(state: Capture) {
    window.clearInterval(timer);
    capture = state;
    if (state === 'recording') timer = window.setInterval(tick, 1000);
    paint();
  }

  function tick() {
    elapsed = Math.min(interviewDuration, elapsed + 1);
    if (elapsed === interviewDuration) transition('complete');
    else paint();
  }

  function toggleCapture() {
    if (capture === 'recording') {
      transition('paused');
      return;
    }
    if (capture === 'complete') {
      elapsed = 0;
      viewed = '';
      question = 'question-1';
    }
    transition('recording');
  }

  function interrupt() {
    transition('interrupted');
    focusControl(root, 'discovery-capture');
  }

  function choose(id: string) {
    question = id;
    paint();
  }

  function seek(id: string) {
    viewed = id;
    paint();
  }

  async function selectMention(id: string) {
    seek(id);
    const transcript = root.querySelector<TranscriptViewer>('#discovery-transcript');
    await transcript?.updateComplete;
    transcript?.shadowRoot?.querySelector<HTMLElement>('[data-current] [part="time"]')?.focus();
  }

  function resize(event: Event) {
    if (!(event instanceof CustomEvent) || typeof event.detail?.width !== 'number') return;
    width = event.detail.width;
    paint();
  }

  function toggleLayout() {
    compact = !compact;
    paint();
  }

  function paint() {
    const last = interviewTurns.findLastIndex(turn => turn.start <= elapsed);
    const turns = capture === 'ready' ? beforeCapture : passages[last] ?? beforeCapture;
    render(html`
      ${liveRuntime({ capture, elapsed, compact, toggleCapture, interrupt, toggleLayout })}
      <aui-split-shell class="discovery-live-split" ?data-compact=${compact} .primaryWidth=${width}
        .min=${200} .max=${360} .handleLabel=${'Resize the question rail'} @aui-split-shell-resized=${resize}>
        ${liveQuestions(question, elapsed, choose)}
        ${liveTranscript(turns, viewed, seek)}
      </aui-split-shell>
      ${liveMentions({ turns, viewed, select: selectMention })}
    `, root);
  }

  window.addEventListener('pagehide', () => {
    if (capture === 'recording') transition('paused');
  });
  paint();
}

const root = document.getElementById('discovery-live');
if (root) mount(root);

const enrollment = document.getElementById('discovery-enrollment');
if (enrollment) mountEnrollment(enrollment);

const inputs = document.getElementById('discovery-inputs');
if (inputs) mountInputs(inputs);

const notepad = document.getElementById('discovery-notepad');
if (notepad) mountNotepad(notepad);

const outcomes = document.getElementById('discovery-outcomes');
if (outcomes) mountOutcomes(outcomes);
