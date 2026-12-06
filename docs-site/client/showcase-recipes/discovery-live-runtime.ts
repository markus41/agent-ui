import { html, nothing } from 'lit';
import '../../../packages/core/dist/components/progress/progress.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import { discoveryCalendar } from '../../../examples/mcp-workspace/discovery.mjs';
import { interviewDuration, interviewOffset, interviewSource } from '../../../examples/mcp-workspace/discovery-session.mjs';

const captureStatus = {
  ready: { label: 'Ready', tone: 'neutral', action: 'Start sample' },
  recording: { label: 'Recording', tone: 'info', action: 'Pause' },
  paused: { label: 'Paused', tone: 'warning', action: 'Resume sample' },
  interrupted: { label: 'Interrupted', tone: 'danger', action: 'Restore sample audio' },
  complete: { label: 'Complete', tone: 'success', action: 'Replay sample' },
} as const;

export type Capture = keyof typeof captureStatus;

type Runtime = {
  capture: Capture;
  elapsed: number;
  compact: boolean;
  toggleCapture: () => void;
  interrupt: () => void;
  toggleLayout: () => void;
};

export function liveRuntime(runtime: Runtime) {
  const { capture, elapsed, compact, toggleCapture, interrupt, toggleLayout } = runtime;
  const { label, tone, action } = captureStatus[capture];
  return html`<header class="discovery-runtime">
    <div class="discovery-runtime-context">
      <h2>${discoveryCalendar.event}</h2>
      <p class="muted">Audio source · ${interviewSource}</p>
    </div>
    <div class="discovery-runtime-progress">
      <div class="discovery-runtime-status">
        <span role="status"><aui-status-pill id="discovery-capture-status" .label=${label} .tone=${tone}
          live-region-mode="delegated"></aui-status-pill></span>
        <span class="discovery-elapsed" aria-label=${elapsed + ' seconds elapsed'}>
          ${interviewOffset(elapsed)} / ${interviewOffset(interviewDuration)}
        </span>
      </div>
      <aui-progress label="Sample interview elapsed" .value=${elapsed} .max=${interviewDuration} size="sm" tone="primary"></aui-progress>
    </div>
    <div class="discovery-runtime-tools">
      <button id="discovery-capture" class="primary" type="button" @click=${toggleCapture}>${action}</button>
      ${capture === 'recording' ? html`<button type="button" @click=${interrupt}>Simulate audio loss</button>` : nothing}
      <button class="discovery-layout-switch" type="button" aria-pressed=${compact} @click=${toggleLayout}>Stack panels</button>
    </div>
    ${capture === 'interrupted' ? html`<p class="discovery-interruption">Sample audio stopped. You can review the transcript already received, <a href="#discovery-notepad">open operator notes</a>, or restore audio.</p>` : nothing}
  </header>`;
}
