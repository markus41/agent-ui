import { html, nothing, render } from 'lit';
import { live } from 'lit/directives/live.js';
import { FlowEntry } from '../../../packages/core/dist/components/flow/flow.js';
import '../../../packages/core/dist/components/badge/badge.js';
import '../../../packages/core/dist/components/capability-checklist/capability-checklist.js';
import '../../../packages/core/dist/components/fact-grid/fact-grid.js';
import '../../../packages/core/dist/components/select/select.js';
import '../../../packages/core/dist/components/state-panel/state-panel.js';
import { environmentFields, modelFacts } from '../../../examples/mcp-workspace/agent-setup-views.mjs';
import { eventText, focusControl } from './workspace-browser.ts';
import { canRunOn, prepareRun, runEnvironments, runModels, runPurposes, storeRunSetup, verifyEnvironment,
  type RunSetup } from './agent-setup-model.ts';

const steps = [
  { id: 'environment', label: 'Model' },
  { id: 'task', label: 'Task' },
  { id: 'review', label: 'Review' },
] as const;
type Step = (typeof steps)[number]['id'];
type SetupReady = Extract<ReturnType<typeof prepareRun>, { kind: 'ready' }>;

const initial: RunSetup = {
  environment: 'local', model: 'text', purpose: 'evidence',
  instructions: 'Compare the accepted West Dock shift report with the draft and cite the paragraph about receipts.',
};

function reviewDetails(setup: SetupReady) {
  const facts = [
    { id: 'environment', term: 'Environment', value: setup.environment.label },
    { id: 'model', term: 'Model', value: setup.model.label },
    { id: 'provider', term: 'Provider and account', value: setup.model.provider + ' · ' + setup.model.account },
    { id: 'role', term: 'Role', value: setup.purpose.label },
    { id: 'workflow', term: 'Workflow', value: setup.purpose.workflow },
    { id: 'output', term: 'Expected output', value: setup.purpose.output },
  ];
  return html`<aui-fact-grid label="Run configuration" .facts=${facts}></aui-fact-grid>
    <h3>Instructions</h3><p class="setup-instructions">${setup.instructions}</p>`;
}

function mount(root: HTMLElement) {
  let setup = initial;
  let step: Step = 'environment';
  let receipt: { accepted: SetupReady; stored: boolean } | undefined;

  function move(next: Step) {
    step = next;
    paint();
    focusControl(root, 'setup-step-title');
  }

  function change(event: Event, field: 'environment' | 'model' | 'purpose') {
    const value = eventText(event, 'value');
    if (field === 'environment') {
      const option = runEnvironments.find(item => item.id === value);
      if (!option) return;
      setup = { ...setup, environment: option.id };
    } else if (field === 'model') {
      const option = runModels.find(item => item.id === value);
      if (!option) return;
      setup = { ...setup, model: option.id };
    } else {
      const option = runPurposes.find(item => item.id === value);
      if (!option) return;
      setup = { ...setup, purpose: option.id };
    }
    paint();
  }

  function instructions(event: Event) {
    if (!(event.currentTarget instanceof HTMLTextAreaElement)) return;
    setup = { ...setup, instructions: event.currentTarget.value };
    paint();
  }

  function reason() {
    const result = step === 'environment' ? verifyEnvironment(setup) : prepareRun(setup);
    return result.kind === 'blocked' ? result.message : '';
  }

  function navigate(event: Event) {
    const detail = FlowEntry.events.FlowNavigate.detail.safeParse(event instanceof CustomEvent ? event.detail : undefined);
    if (!detail.success || detail.data.from !== step) return;
    if (detail.data.direction === 'back' && step === 'task') move('environment');
    if (detail.data.direction !== 'next' || reason()) return;
    if (step === 'environment') move('task');
    else if (step === 'task') move('review');
  }

  function launch(proposal: SetupReady) {
    if (receipt || step !== 'review') return;
    const accepted = prepareRun(setup);
    if (accepted.kind !== 'ready' || JSON.stringify(accepted) !== JSON.stringify(proposal)) return;
    const stored = storeRunSetup({ ...setup, instructions: accepted.instructions });
    receipt = { accepted, stored };
    paint();
    focusControl(root, 'setup-receipt-title');
  }

  function environmentPanel() {
    const environment = runEnvironments.find(item => item.id === setup.environment);
    const model = runModels.find(item => item.id === setup.model);
    if (!environment || !model) return nothing;
    const availability = verifyEnvironment(setup);
    return html`<section class="setup-panel" aria-labelledby="setup-step-title">
      <h2 id="setup-step-title" tabindex="-1">Choose an environment and model</h2>
      <div class="setup-options">
        <div class="setup-option">
          <label for="agent-env">Environment</label>
          <aui-select id="agent-env" label="Environment" .value=${setup.environment}
            .options=${runEnvironments.map(item => ({ value: item.id, label: item.label + (item.connection === 'Ready' ? '' : ' (unreachable)') }))}
            @aui-select-changed=${(event: Event) => change(event, 'environment')}></aui-select>
        </div>
        <div class="setup-option">
          <label for="agent-model">Model</label>
          <aui-select id="agent-model" label="Model" .value=${setup.model}
            .options=${runModels.map(item => ({
              value: item.id, label: item.label + (canRunOn(item, setup.environment) ? '' : ' (unavailable here)'),
            }))} @aui-select-changed=${(event: Event) => change(event, 'model')}></aui-select>
          <aui-badge label=${availability.kind === 'ready' ? 'Available on this environment' : 'Unavailable on this environment'}
            tone=${availability.kind === 'ready' ? 'success' : 'warning'}></aui-badge>
        </div>
        <aui-state-panel label="Environment check" .fields=${environmentFields(environment)}></aui-state-panel>
        <aui-fact-grid label="Model details" .facts=${modelFacts(model)}></aui-fact-grid>
      </div>
    </section>`;
  }

  function taskPanel() {
    const purpose = runPurposes.find(item => item.id === setup.purpose);
    if (!purpose) return nothing;
    return html`<section class="setup-panel" aria-labelledby="setup-step-title">
      <h2 id="setup-step-title" tabindex="-1">Give the run a task</h2>
      <div class="setup-options">
        <div class="setup-option">
          <label for="agent-purpose">Role</label>
          <aui-select id="agent-purpose" label="Role" .value=${setup.purpose}
            .options=${runPurposes.map(item => ({ value: item.id, label: item.label }))}
            @aui-select-changed=${(event: Event) => change(event, 'purpose')}></aui-select>
          <label for="run-instructions">Instructions</label>
          <textarea id="run-instructions" rows="5" maxlength="600" .value=${live(setup.instructions)}
            aria-describedby="instruction-count" @input=${instructions}></textarea>
          <p class="muted" id="instruction-count">${setup.instructions.length} of 600 characters</p>
        </div>
        <div class="setup-option">
          <aui-fact-grid label="Task details" .facts=${[
            { id: 'workflow', term: 'Workflow', value: purpose.workflow }, { id: 'output', term: 'Expected output', value: purpose.output },
          ]}></aui-fact-grid>
          <aui-capability-checklist label="What the sample can do" .items=${[
            { id: 'read', name: 'Read sample evidence', status: 'ready' },
            { id: 'write', name: 'Send or publish to another system', status: 'unavailable', reason: 'The sample runs in your browser.' },
          ]}></aui-capability-checklist>
        </div>
      </div>
    </section>`;
  }

  function reviewPanel() {
    const result = prepareRun(setup);
    if (result.kind !== 'ready') return nothing;
    return html`<section class="setup-panel" aria-labelledby="setup-step-title">
      <h2 id="setup-step-title" tabindex="-1">Review the proposed run</h2>
      ${reviewDetails(result)}
      <p>The sample host records this setup in your tab. It sends no request to any model or machine.</p>
      <div class="workday-actions">
        <button type="button" @click=${() => move('task')}>Edit instructions</button>
        <button type="button" class="primary" @click=${() => launch(result)}>Launch sample run</button>
      </div>
    </section>`;
  }

  function paint() {
    if (receipt) {
      render(html`<section class="setup-receipt" aria-labelledby="setup-receipt-title">
        <h2 id="setup-receipt-title" tabindex="-1">Sample run configured</h2>
        ${reviewDetails(receipt.accepted)}
        ${!receipt.stored ? html`<p>This tab could not save the setup. The sample workspace is still available.</p>` : nothing}
        <a class="recipe-action" href=${receipt.stored ? '../agent-run-workspace/?setup=latest' : '../agent-run-workspace/'}>
          Open sample run workspace
        </a>
      </section>`, root);
      return;
    }
    const message = reason();
    const index = steps.findIndex(item => item.id === step);
    const progress = steps.map((item, position) => ({ ...item, status: position < index ? 'completed' : 'pending' }));
    render(html`<aui-flow class="agent-setup-flow" data-step=${step} label="Run setup" .steps=${progress}
      .current=${step} .canAdvance=${!message} .blockedReason=${message} @aui-flow-navigate=${navigate}>
      ${step === 'environment' ? environmentPanel() : step === 'task' ? taskPanel() : reviewPanel()}
    </aui-flow>`, root);
  }

  paint();
}

const root = document.getElementById('agent-setup');
if (root) mount(root);
