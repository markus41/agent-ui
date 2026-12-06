import { html, render } from 'lit';
import '../../../packages/core/dist/components/process-map/process-map.js';
import { downloadArtifact } from './artifact-download.ts';
import { returnsProcess } from '../../../examples/mcp-workspace/discovery-outcomes.mjs';

type Step = { label: string; description?: string; source?: { label: string } };
const processSteps: readonly Step[] = returnsProcess;

export function mountProcess(root: HTMLElement) {
  function download() {
    const outline = processSteps.map((step, index) => [
      (index + 1) + '. ' + step.label,
      step.description,
      step.source?.label,
    ].filter(Boolean).join('\n')).join('\n\n');
    downloadArtifact('returns-approval-outline.txt', 'text/plain;charset=utf-8', outline);
  }

  render(html`
    <aui-process-map label="Returns approval process" .steps=${returnsProcess} .interactive=${false}></aui-process-map>
    <div class="workday-actions">
      <a href="../discovery-live/#discovery-outcomes">Open cited Discovery outcome</a>
      <button type="button" @click=${download}>Download process outline</button>
    </div>`, root);
}
