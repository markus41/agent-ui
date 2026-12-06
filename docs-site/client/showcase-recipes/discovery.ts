import { html, render } from 'lit';
import '../../../packages/core/dist/components/flow/flow.js';
import { discoveryContext, discoveryServices, setupChoices } from '../../../examples/mcp-workspace/discovery.mjs';
import { blankDraft, importCalendar, setupDefaults, validateDraft } from './discovery-state.ts';
import type { DraftField, Service, SetupField } from './discovery-state.ts';
import { editBrief, reviewBrief } from './discovery-brief.ts';
import { serviceControls, setupPanel } from './discovery-setup.ts';
import { eventText, focusControl } from './workspace-browser.ts';

const steps = [
  { id: 'setup', label: 'Setup' },
  { id: 'brief', label: 'Brief' },
  { id: 'review', label: 'Review' },
] as const;
type Step = (typeof steps)[number]['id'];

function mount(root: HTMLElement) {
  let step: Step = 'setup';
  let setup = setupDefaults('defaults');
  let draft = { ...blankDraft };
  let imported = false;
  let completed = false;
  let issue: ReturnType<typeof validateDraft>;
  let message = '';
  const edited = new Set<DraftField>();
  const offline = new Set<Service>();

  function go(next: Step) {
    step = next;
    message = '';
    paint();
    focusControl(root, 'discovery-step-heading');
  }

  function submit() {
    issue = validateDraft(draft);
    if (issue) {
      paint();
      focusControl(root, 'discovery-' + issue.key);
      return;
    }
    go('review');
  }

  function changeStep(event: Event) {
    if (eventText(event, 'from') !== step) return;
    const direction = eventText(event, 'direction');
    if (direction === 'back') go(step === 'review' ? 'brief' : 'setup');
    if (direction === 'next' && step === 'setup') go('brief');
    if (direction === 'complete' && step === 'review' && !completed) {
      completed = true;
      message = 'Engagement brief kept for this sample session.';
      paint();
      focusControl(root, 'discovery-receipt');
    }
  }

  function changeSetup(field: SetupField, value: string) {
    if (!setupChoices[field].options.some(choice => choice.value === value)) return;
    setup = { ...setup, [field]: value };
    completed = false;
    paint();
  }

  function useSample() {
    setup = setupDefaults('sample');
    completed = false;
    message = 'Local sample settings selected.';
    paint();
  }

  function update(field: DraftField, value: string) {
    draft[field] = value;
    edited.add(field);
    completed = false;
    if (issue?.key === field) {
      issue = undefined;
      paint();
    }
  }

  function prefill() {
    if (setup.calendar !== 'sample' || offline.has('calendar') || imported) return;
    draft = importCalendar(draft, edited);
    imported = true;
    completed = false;
    message = 'Sample calendar details imported. Your edits were kept.';
    issue = undefined;
    paint();
    focusControl(root, 'discovery-title');
  }

  function suggest() {
    if (setup.model !== 'sample' || offline.has('model') || draft.questions.trim()) return;
    update('questions', discoveryContext.questions.join('\n'));
    paint();
    focusControl(root, 'discovery-questions');
  }

  function setService(id: Service, down: boolean) {
    if (down) offline.add(id);
    else offline.delete(id);
    message = down ? '' : 'Sample service restored. Your choices and brief are still here.';
    paint();
  }

  function recover(id: Service) {
    const service = discoveryServices.find(item => item.id === id && offline.has(id));
    if (!service) return;
    changeSetup(service.field, service.value);
    message = `${service.recovery}. Your brief is still here.`;
    paint();
    focusControl(root, 'discovery-step-heading');
  }

  function currentPanel() {
    if (step === 'setup') return setupPanel(setup, offline, changeSetup, useSample);
    if (step === 'brief') return editBrief({ draft, setup, offline, imported, issue, update, prefill, suggest, submit });
    return reviewBrief(draft, setup, imported);
  }

  function paint() {
    const activeIndex = steps.findIndex(item => item.id === step);
    const progress = steps.map((item, index) => ({
      ...item, status: index < activeIndex || completed ? 'completed' : 'pending',
    }));
    render(html`
      ${serviceControls(offline, setService, recover)}
      <aui-flow class="discovery-flow" data-step=${step} data-saved=${completed} label="Interview preparation"
        .steps=${progress} .current=${step} @aui-flow-navigate=${changeStep}>${currentPanel()}</aui-flow>
      <p class="discovery-status" id="discovery-receipt" tabindex="-1" role="status">${message}</p>
    `, root);
  }

  paint();
}

const root = document.getElementById('discovery-intake');
if (root) mount(root);
