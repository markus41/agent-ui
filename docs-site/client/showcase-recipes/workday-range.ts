import { html, nothing, render } from 'lit';
import {
  DateDurationInputEntry, resolveDateDuration, type DateDurationValue,
} from '../../../packages/core/dist/components/date-duration-input/date-duration-input.js';
import { workdayRangeExamples, workdayTimeZones } from '../../../examples/mcp-workspace/date-duration-views.mjs';

type SampleRange = { id: string; title: string; value: DateDurationValue };
const presets: readonly SampleRange[] = workdayRangeExamples;
const first = presets[0];

function mount(root: HTMLElement, initial: SampleRange) {
  let preset = initial.id;
  let draft = initial.value;
  let recorded: { start: string; end: string; zone: string; minutes: number } | undefined;

  function chooseExample(event: Event) {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    const id = event.currentTarget.value;
    const next = presets.find(option => option.id === id);
    if (!next) return;
    preset = next.id;
    draft = next.value;
    paint();
  }

  function change(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const result = DateDurationInputEntry.events.ChangeRequested.detail.safeParse(event.detail);
    if (!result.success || !workdayTimeZones.includes(result.data.value.timeZone)) return;
    draft = result.data.value;
    paint();
  }

  function record() {
    const resolution = resolveDateDuration(draft);
    if (resolution.kind !== 'ready') return;
    recorded = { start: resolution.start, end: resolution.end, zone: draft.timeZone, minutes: draft.durationMinutes };
    paint();
    root.querySelector<HTMLElement>('#recorded-sample-time')?.focus();
  }

  function paint() {
    const current = resolveDateDuration(draft);
    render(html`<div class="range-page">
      <label class="range-example">Sample
        <select .value=${preset} @change=${chooseExample}>
          ${presets.map(option => html`<option value=${option.id} .selected=${preset === option.id}>${option.title}</option>`)}
        </select>
      </label>
      <aui-date-duration-input label="West Dock shift handoff" .value=${draft} .timeZones=${workdayTimeZones}
        @aui-date-duration-change-requested=${change}></aui-date-duration-input>
      <div class="workday-actions">
        <button type="button" class="primary" ?disabled=${current.kind !== 'ready'} @click=${record}>Record sample range</button>
      </div>
      ${recorded ? html`<section class="range-receipt" aria-labelledby="recorded-sample-time">
        <h2 id="recorded-sample-time" tabindex="-1">Last recorded sample range</h2>
        <p>${recorded.minutes} minutes · ${recorded.zone}</p>
        <dl>
          <div><dt>Starts in UTC</dt><dd><time datetime=${recorded.start}>${recorded.start.replace('T', ' ').slice(0, 16)} UTC</time></dd></div>
          <div><dt>Ends in UTC</dt><dd><time datetime=${recorded.end}>${recorded.end.replace('T', ' ').slice(0, 16)} UTC</time></dd></div>
        </dl>
      </section>` : nothing}
    </div>`, root);
  }

  paint();
}

const root = document.getElementById('dispatch-range');
if (root && first) mount(root, first);
