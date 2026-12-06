import { html, nothing } from 'lit';
import { live } from 'lit/directives/live.js';
import '../../../packages/core/dist/components/agent-form/agent-form.js';
import '../../../packages/core/dist/components/meeting-brief/meeting-brief.js';
import { discoveryCalendar, meetingBrief, setupChoices } from '../../../examples/mcp-workspace/discovery.mjs';
import type { Draft, DraftField, Service, Setup } from './discovery-state.ts';

const details = [
  { id: 'title', label: 'Meeting title', type: 'text', max: 300 },
  { id: 'date', label: 'Meeting date', type: 'date' },
  { id: 'time', label: 'Start time (UTC)', type: 'time' },
  { id: 'duration', label: 'Duration in minutes', type: 'number' },
  { id: 'participants', label: 'Participants', type: 'text', max: 1920, hint: 'Separate names with commas.' },
] as const;

const prompts = [
  { id: 'goal', label: 'Meeting goal', hint: 'What do you need to understand?', max: 300, required: true },
  { id: 'context', label: 'Existing context', hint: 'Add what the participants already know.', max: 1200, required: false },
  { id: 'questions', label: 'Discovery questions', hint: 'One question per line.', max: 3600, required: true },
] as const;

type BriefProps = {
  draft: Draft;
  setup: Setup;
  offline: ReadonlySet<Service>;
  imported: boolean;
  issue?: ReturnType<typeof import('./discovery-state.ts').validateDraft>;
  update: (field: DraftField, value: string) => void;
  prefill: () => void;
  suggest: () => void;
  submit: () => void;
};

function inputValue(event: Event): string {
  const field = event.currentTarget;
  return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value : '';
}

function sourceNotice(props: BriefProps) {
  if (props.imported) return html`<aui-banner tone="info"
    message=${`Imported from ${discoveryCalendar.name}. Meeting title, date, start time, duration, and participants are editable.`}>
  </aui-banner>`;
  if (props.setup.calendar !== 'sample' || props.offline.has('calendar')) return nothing;
  return html`<aui-banner tone="info"
    message=${`Import “${discoveryCalendar.event}” from ${discoveryCalendar.name}. You can edit the title, date, time, duration, and participants.`}
    action-label="Use sample calendar details" @aui-banner-action-activated=${props.prefill}></aui-banner>`;
}

export function editBrief(props: BriefProps) {
  const hasSuggestions = props.setup.model === 'sample' && !props.offline.has('model') && !props.draft.questions.trim();
  return html`<section class="discovery-panel" aria-labelledby="discovery-step-heading">
    <h2 id="discovery-step-heading" tabindex="-1">Edit the engagement brief</h2>
    ${sourceNotice(props)}
    <aui-agent-form label="Engagement brief" submit-label="Review brief" @aui-agent-form-submit-requested=${props.submit}>
      <div class="discovery-fields">
        ${details.map(field => html`<aui-field label=${field.label} .hint=${'hint' in field ? field.hint : ''}
          .error=${props.issue?.key === field.id ? props.issue.message : ''} required>
          <input id=${'discovery-' + field.id} type=${field.type} aria-label=${field.label}
            .value=${live(props.draft[field.id])} min=${field.id === 'duration' ? 1 : nothing}
            max=${field.id === 'duration' ? 300 : nothing} maxlength=${'max' in field ? field.max : nothing}
            @input=${(event: Event) => props.update(field.id, inputValue(event))}>
        </aui-field>`)}
      </div>
      <div class="discovery-brief-questions">
        ${prompts.map(field => html`<aui-field label=${field.label} .hint=${field.hint}
          ?required=${field.required} .error=${props.issue?.key === field.id ? props.issue.message : ''}>
          <textarea id=${'discovery-' + field.id} aria-label=${field.label} maxlength=${field.max}
            rows=${field.id === 'questions' ? 4 : 2} .value=${live(props.draft[field.id])}
            @input=${(event: Event) => props.update(field.id, inputValue(event))}></textarea>
        </aui-field>`)}
        ${hasSuggestions ? html`<button type="button" @click=${props.suggest}>Use sample questions</button>` : nothing}
      </div>
    </aui-agent-form>
  </section>`;
}

export function reviewBrief(draft: Draft, setup: Setup, imported: boolean) {
  return html`<section class="discovery-panel" aria-labelledby="discovery-step-heading">
    <h2 id="discovery-step-heading" tabindex="-1">Review the engagement brief</h2>
    <aui-meeting-brief .brief=${meetingBrief(draft)}></aui-meeting-brief>
    ${draft.context.trim() ? html`<section class="discovery-context">
      <h3>Existing context</h3><p>${draft.context}</p>
    </section>` : nothing}
    <dl class="discovery-review-details">
      <div><dt>Methodology</dt><dd>${setupChoices.methodology.options.find(item => item.value === setup.methodology)?.label}</dd></div>
      <div><dt>Calendar source</dt><dd>${imported ? discoveryCalendar.name : 'Entered manually'}</dd></div>
      <div><dt>Capture mode</dt><dd>${setupChoices.audio.options.find(item => item.value === setup.audio)?.label}</dd></div>
    </dl>
  </section>`;
}
