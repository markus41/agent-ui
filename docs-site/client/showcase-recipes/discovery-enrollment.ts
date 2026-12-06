import { html, nothing, render } from 'lit';
import { Flow } from '../../../packages/core/dist/components/flow/flow.js';
import '../../../packages/core/dist/components/progress/progress.js';
import '../../../packages/core/dist/components/state-panel/state-panel.js';
import { enrollmentPrompts } from '../../../examples/mcp-workspace/discovery-capture.mjs';
import { eventText, focusControl } from './workspace-browser.ts';

const stages = [
  { id: 'readiness', label: 'Readiness' },
  { id: 'prompts', label: 'Prompts' },
  { id: 'review', label: 'Review' },
] as const;
type Stage = (typeof stages)[number]['id'];

export function mountEnrollment(root: HTMLElement) {
  let stage: Stage = 'readiness';
  let captured = 0;
  let taking = false;
  let failed = false;
  let finished = false;
  let timer: number | undefined;

  function show(next: Stage) {
    stage = next;
    paint();
    const flow = root.querySelector('aui-flow');
    if (flow instanceof Flow) {
      void flow.updateComplete.then(() => {
        if (stage === next) focusControl(root, 'enrollment-panel-title');
      });
    } else {
      focusControl(root, 'enrollment-panel-title');
    }
  }

  function next(event: Event) {
    if (eventText(event, 'from') !== stage || taking) return;
    const direction = eventText(event, 'direction');
    if (direction === 'back') show(stage === 'review' ? 'prompts' : 'readiness');
    if (direction === 'next' && stage === 'readiness') show('prompts');
    if (direction === 'next' && stage === 'prompts' && captured === enrollmentPrompts.length) show('review');
    if (direction === 'complete' && stage === 'review') {
      finished = true;
      show('review');
    }
  }

  function record() {
    if (taking || stage !== 'prompts' || captured >= enrollmentPrompts.length) return;
    taking = true;
    failed = false;
    paint();
    timer = window.setTimeout(() => {
      taking = false;
      captured++;
      paint();
      if (captured === enrollmentPrompts.length) focusControl(root, 'enrollment-panel-title');
    }, 850);
  }

  function interrupt() {
    window.clearTimeout(timer);
    taking = false;
    failed = true;
    paint();
    focusControl(root, 'enrollment-record');
  }

  function promptPanel() {
    if (captured === enrollmentPrompts.length) {
      return html`<h3 id="enrollment-panel-title" tabindex="-1">Both prompts captured</h3>
        <p>Continue to review the sample results.</p>`;
    }
    return html`<h3 id="enrollment-panel-title" tabindex="-1">Prompt ${captured + 1} of ${enrollmentPrompts.length}</h3>
      <p>${enrollmentPrompts[captured]}</p>
      ${failed ? html`<p role="alert">Sample capture stopped. Earlier prompts are kept. Retry this prompt.</p>` : nothing}
      <div class="discovery-capture-actions">
        <button id="enrollment-record" class="primary" type="button" aria-disabled=${taking}
          @click=${record}>${taking ? 'Capturing sample…' : failed ? 'Retry this prompt' : 'Capture this prompt'}</button>
        ${taking ? html`<button type="button" @click=${interrupt}>Simulate capture failure</button>` : nothing}
      </div>`;
  }

  function statusPanel() {
    if (stage === 'prompts') return promptPanel();
    const readiness = stage === 'readiness';
    const fields = [
      { id: 'source', path: 'Source', value: 'Scripted sample' },
      { id: 'capture', path: 'Microphone', value: 'Off' },
      { id: 'storage', path: 'Voice storage', value: 'No voice data stored' },
      { id: 'prompts', path: 'Prompts captured', value: `${captured} of ${enrollmentPrompts.length}` },
    ];
    return html`<h3 id="enrollment-panel-title" tabindex="-1">${readiness ? 'Ready to try enrollment' : 'Review sample enrollment'}</h3>
      <aui-state-panel label=${readiness ? 'Capture readiness' : 'Capture results'} .fields=${fields}></aui-state-panel>`;
  }

  function paint() {
    const index = stages.findIndex(item => item.id === stage);
    const steps = stages.map((item, position) => ({ ...item, status: position < index ? 'completed' : 'pending' }));
    const canAdvance = stage !== 'prompts' || captured === enrollmentPrompts.length;
    render(html`
      <h2>Voice enrollment</h2>
      <p>Try two scripted prompts. The microphone stays off and no voice profile is created.</p>
      ${finished ? html`<h3 id="enrollment-panel-title" tabindex="-1">Sample enrollment complete</h3>
        <p>Both prompts passed. You can continue with the interview or import your own files below.</p>
        <div><button type="button" @click=${() => {
          captured = 0;
          failed = false;
          finished = false;
          show('readiness');
        }}>Restart enrollment</button></div>`
        : html`<aui-progress label="Prompts captured" .value=${captured} .max=${enrollmentPrompts.length}></aui-progress>
          <aui-flow class="discovery-capture-flow" label="Sample voice enrollment" .steps=${steps} .current=${stage}
            .canAdvance=${canAdvance} .allowBack=${!taking}
            blocked-reason="Capture both prompts to review the result." @aui-flow-navigate=${next}>
            <div class="discovery-capture-panel">${statusPanel()}</div>
          </aui-flow>`}
    `, root);
  }

  paint();
}
