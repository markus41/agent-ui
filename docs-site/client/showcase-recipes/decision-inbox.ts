import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/choice-row/choice-row.js';
import '../../../packages/core/dist/components/decision-card/decision-card.js';
import '../../../packages/core/dist/components/drawer/drawer.js';
import '../../../packages/core/dist/components/filter-bar/filter-bar.js';
import '../../../packages/core/dist/components/interrupt-prompt/interrupt-prompt.js';
import '../../../packages/core/dist/components/record-list/record-list.js';

const lanes = [
  { id: 'attention', label: 'Needs attention' },
  { id: 'progress', label: 'In progress' },
  { id: 'resolved', label: 'Resolved' },
] as const;
type Lane = (typeof lanes)[number]['id'];

const options = [
  { value: 'hold', label: 'Keep the hold (recommended)', description: 'Wait for a signed ramp inspection. The current dispatch schedule slips.' },
  { value: 'reroute', label: 'Use the north gate', description: 'Keep the dispatch slot. The crew must move loading equipment and confirm the route.' },
] as const;
type Choice = (typeof options)[number]['value'];
type Request = {
  id: string; title: string; question: string; lane: Lane;
  answer?: Choice; draft: Choice;
};
const initial: readonly Request[] = [
  { id: 'ramp', title: 'West ramp handoff', question: 'How should this shift handle the unsigned ramp inspection?', lane: 'attention', draft: 'hold' },
  { id: 'tide', title: 'Tide advisory', question: 'Should the overnight dispatch stay on hold or move to the north gate?', lane: 'attention', draft: 'hold' },
  { id: 'barrier', title: 'South barrier review', question: 'The lane still has a barrier. Which instruction should the handoff carry?', lane: 'progress', draft: 'hold' },
  { id: 'crane', title: 'Crane access review', question: 'What did the previous shift decide for crane access?', lane: 'resolved', answer: 'reroute', draft: 'reroute' },
];

function field(event: Event, key: string): string {
  if (!(event instanceof CustomEvent)) return '';
  const value = event.detail?.[key];
  return typeof value === 'string' ? value : '';
}

function mount(root: HTMLElement): void {
  const requests = initial.map(item => ({ ...item }));
  const selections = new Map<Lane, string>();
  let lane: Lane = 'attention';
  let open = false;
  let status = '';

  const selectLane = (id: string) => {
    const tab = lanes.find(l => l.id === id);
    if (!tab) return;
    lane = tab.id;
    renderPage();
  };

  const selectRequest = (id: string) => {
    if (!requests.some(item => item.id === id && item.lane === lane)) return;
    selections.set(lane, id);
    renderPage();
    root.querySelector<HTMLElement>('#decision-current')?.focus();
  };

  const setChoice = (request: Request, value: string) => {
    const match = options.find(option => option.value === value);
    if (!match || request.lane === 'resolved') return;
    request.draft = match.value;
    renderPage();
  };

  const move = (request: Request, next: Lane) => {
    request.lane = next;
    selections.set(next, request.id);
    lane = next;
  };

  const setOpen = (value: boolean) => {
    open = value;
    renderPage();
  };

  const save = (event: Event, request: Request) => {
    if (!open || request.lane !== 'progress' || field(event, 'promptId') !== request.id ||
      field(event, 'selected') !== request.draft) return;
    request.answer = request.draft;
    move(request, 'resolved');
    status = `${request.title} is resolved. Your answer is recorded in the sample.`;
    setOpen(false);
  };

  function renderDetail(request: Request) {
    const picked = options.find(option => option.value === request.answer);
    return html`
      <h2 id="decision-current" tabindex="-1">${request.title}</h2>
      <aui-decision-card .summary=${'Shift instruction'} .question=${request.question}
        .statusCopy=${lanes.find(group => group.id === request.lane)?.label ?? ''}
        .decision=${picked ? 'approved' : 'pending'}>
        ${picked ? nothing : html`
          <p slot="notice">The waiting run uses the recorded answer. No dispatch changes run here.</p>
          <aui-choice-row slot="fields" label="Decision options" .options=${options} .value=${request.draft}
            @aui-choice-change=${(event: Event) => setChoice(request, field(event, 'value'))}></aui-choice-row>
        `}
      </aui-decision-card>
      <div class="handoff-actions">
          <button id="decision-open" class="primary" type="button" @click=${() => {
            if (request.lane === 'attention') move(request, 'progress');
            status = picked ? '' : `${request.title} is waiting for your answer.`;
            setOpen(true);
          }}>${picked ? 'View recorded answer' : 'Answer request'}</button>
      </div>
      ${picked ? html`<p class="decision-receipt">Recorded answer: ${picked.label}. ${picked.description}</p>` : nothing}
      <aui-drawer heading="Decision answer" .open=${open} dismissible size="md"
        @aui-drawer-dismissed=${() => setOpen(false)}>
        ${picked ? html`<p>${picked.label}. ${picked.description}</p>` : html`
          <aui-interrupt-prompt
            .promptId=${request.id} .question=${request.question}
            .context=${'Review the consequences before recording your answer.'}
            .choices=${options.map(({ value, label, description }) => ({ id: value, label, description }))}
            .selected=${request.draft} .canSubmit=${true}
            .submitLabel=${'Record sample answer'} .cancelLabel=${'Return to inbox'}
            @aui-interrupt-choice-requested=${(event: Event) => setChoice(request, field(event, 'id'))}
            @aui-interrupt-submit-requested=${(event: Event) => save(event, request)}
            @aui-interrupt-cancel-requested=${() => setOpen(false)}></aui-interrupt-prompt>
        `}
      </aui-drawer>
    `;
  }

  function renderPage() {
    const visible = requests.filter(item => item.lane === lane);
    const selected = visible.find(item => item.id === selections.get(lane)) ?? visible[0];
    const filters = lanes.map(group => ({
      ...group, count: requests.filter(item => item.lane === group.id).length,
    }));
    render(html`
      <aui-filter-bar label="Decision status" .options=${filters} .selected=${lane}
        @aui-filter-selected=${(event: Event) => selectLane(field(event, 'id'))}></aui-filter-bar>
      <p class="decision-inbox-status" role="status">${status}</p>
      <div class="decision-inbox-layout">
        <section aria-labelledby="requests-title">
          <h2 id="requests-title">Requests</h2>
          <aui-record-list label="Decision requests" empty-note="No requests need review here."
            .records=${visible.map(item => ({
              id: item.id, title: item.title, meta: item.id === selected?.id ? 'In view' : undefined,
            }))}
            @aui-record-list-activated=${(event: Event) => selectRequest(field(event, 'id'))}></aui-record-list>
        </section>
        <section class="decision-detail" aria-label="Selected request">
          ${selected ? renderDetail(selected) : html`<p>Choose another status to see its requests.</p>`}
        </section>
      </div>
    `, root);
  }

  renderPage();
}
const root = document.getElementById('decision-inbox');
if (root) mount(root);
