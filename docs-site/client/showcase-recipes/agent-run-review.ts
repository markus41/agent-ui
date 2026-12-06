import { html, nothing } from 'lit';
import { toToolCallCardProps, toTranscriptEntries, type AgentRunViewModel } from '../../../packages/ag-ui/dist/index.js';
import '../../../packages/core/dist/components/banner/banner.js';
import '../../../packages/core/dist/components/decision-card/decision-card.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import '../../../packages/core/dist/components/tool-call-card/tool-call-card.js';
import '../../../packages/core/dist/components/transcript/transcript.js';

export type RunFixture = Readonly<{
  repository: string; runId: string; title: string; intro: string;
  tool: Readonly<{ name: string; result: string }>;
  evidence: Readonly<{ label: string; href: string }>;
  decision: Readonly<{ id: string; question: string; options: readonly { id: string; label: string }[] }>;
}>;
export type RunDecisionReceipt = Readonly<{ runId: string; decisionId: string; choice: string }>;

export function runStream(model: AgentRunViewModel, run: RunFixture) {
  const entries = toTranscriptEntries(model);
  const tool = model.toolCalls[0];
  const card = tool ? toToolCallCardProps(model, tool.id) : undefined;
  return html`
    ${entries.length ? html`<aui-transcript label="Run transcript" .entries=${entries}></aui-transcript>`
      : html`<p class="muted">${run.intro}</p>`}
    ${card ? html`<div class="run-tool">
      <h3>Tool result</h3>
      <aui-tool-call-card tool-name=${card.toolName} phase=${card.phase} state=${card.state}
        summary=${card.summary ?? ''} .output=${card.output} .input=${card.input}
        ?show-payloads=${tool.result !== undefined}></aui-tool-call-card>
      ${tool.result !== undefined ? html`<p>${tool.result}</p>
        <a href=${run.evidence.href} target="_blank" rel="noopener">${run.evidence.label} (new tab)</a>` : nothing}
    </div>` : nothing}
  `;
}

type RunDecisionOptions = {
  run: RunFixture;
  receipt: RunDecisionReceipt | undefined;
  open: boolean;
  show: (id: string) => void;
  answer: (id: string, option: string) => void;
};

function decisionPanel(run: RunFixture, response: string | undefined, answer: RunDecisionOptions['answer']) {
  return html`<section class="run-decision" aria-labelledby=${run.decision.id}>
    <h3 id=${run.decision.id} tabindex="-1">${response ? 'Decision receipt' : 'Waiting decision'}</h3>
    <aui-decision-card summary=${run.title} question=${run.decision.question}
      decision=${response ? 'approved' : 'pending'} status-copy=${response ? 'Recorded · ' + response : 'Decision needed'}>
      ${response ? nothing : html`<div slot="actions" class="workday-actions">
        ${run.decision.options.map(option => html`<button type="button" @click=${() => answer(run.decision.id, option.id)}>
          ${option.label}
        </button>`)}
      </div>`}
    </aui-decision-card>
    ${response ? html`<p>Recorded for ${run.repository}. The sample host applies this answer once.</p>` : nothing}
  </section>`;
}

export function runDecision({ run, receipt, open, show, answer }: RunDecisionOptions) {
  const response = run.decision.options.find(option => option.id === receipt?.choice)?.label;
  return html`
    <aui-banner tone=${response ? 'info' : 'warning'}
      message=${response ? 'A decision is recorded for this run.' : 'This run is waiting for a decision.'}
      action-label=${response ? 'Open decision receipt' : 'Open waiting decision'}
      @aui-banner-action-activated=${() => show(run.decision.id)}></aui-banner>
    ${open ? decisionPanel(run, response, answer) : nothing}
  `;
}
