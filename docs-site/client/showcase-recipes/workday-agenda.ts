import { html, render } from 'lit';
import { AvailabilityPickerEntry, type AvailabilitySlot } from '../../../packages/core/dist/components/availability-picker/availability-picker.js';
import '../../../packages/core/dist/components/meeting-list/meeting-list.js';
import { ScheduleGridEntry } from '../../../packages/core/dist/components/schedule-grid/schedule-grid.js';
import { setLocaleContext } from '../../../packages/core/dist/localization.js';
import { calendarRange, durations, makeProposal, makeSchedule, meetings, timeZone } from './workday-agenda-model.ts';

const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
const format = (slot: AvailabilitySlot) => clock.format(new Date(slot.start)) + ' to ' + clock.format(new Date(slot.end)) + ' Pacific';
const requested = (event: Event): unknown => event instanceof CustomEvent ? event.detail : undefined;

function mount(root: HTMLElement) {
  let duration = durations[0] ?? 30;
  let selected = '';
  let message = '';
  let confirmed: AvailabilitySlot | undefined;
  const proposal = () => makeProposal(duration, selected);

  function choose(start: string, end: string) {
    const slot = proposal().slots.find(item => item.start === start && item.end === end);
    if (!slot || slot.status === 'busy' || slot.status === 'conflict') {
      message = slot?.statusDetail ?? 'Choose one of the proposed times.';
      paint();
      return;
    }
    selected = slot.id;
    message = 'Proposed time: ' + format(slot);
    paint();
  }

  function choosePicker(event: Event) {
    const result = AvailabilityPickerEntry.events.SelectionRequested.detail.safeParse(requested(event));
    if (result.success) choose(result.data.start, result.data.end);
  }

  function chooseGrid(event: Event) {
    const result = ScheduleGridEntry.events.SlotSelectRequested.detail.safeParse(requested(event));
    if (result.success) choose(result.data.start, result.data.end);
  }

  function changeDuration(event: Event) {
    const result = AvailabilityPickerEntry.events.ChangeRequested.detail.safeParse(requested(event));
    if (!result.success || !durations.includes(result.data.durationMinutes)) return;
    duration = result.data.durationMinutes;
    selected = '';
    message = 'Choose a time for a ' + duration + '-minute handoff.';
    paint();
  }

  function confirm() {
    const slot = proposal().slots.find(item => item.id === selected);
    if (!slot || slot.status === 'busy' || slot.status === 'conflict') return;
    confirmed = slot;
    message = 'Sample handoff recorded for ' + format(slot) + '. No invitation was sent.';
    paint();
    root.querySelector<HTMLElement>('#workday-time-feedback')?.focus();
  }

  function paint() {
    const draft = proposal();
    const agenda = confirmed ? meetings.map(item => item.key === 'handoff'
      ? { ...item, start: confirmed?.start ?? item.start, end: confirmed?.end ?? item.end } : item) : meetings;
    render(html`
      <section aria-labelledby="workday-calendar-title" class="workday-agenda">
        <h2 id="workday-calendar-title">Wednesday, December 9</h2>
        <aui-meeting-list label="Dispatch calendar · Pacific" .range=${calendarRange} .meetings=${agenda} disabled></aui-meeting-list>
        <p>${confirmed ? 'The sample handoff now appears at the recorded time.' : 'West Dock handoff overlaps the safety briefing from 9:30 to 10:00 a.m. Pacific. Review the invitation from Casey Rivera.'}</p>
      </section>
      <section aria-labelledby="workday-reschedule-title" class="workday-agenda">
        <h2 id="workday-reschedule-title">Find a time for the handoff</h2>
        <p>Both attendees work 9:00 a.m. to 5:00 p.m. Pacific. Busy and out-of-hours proposals are unavailable.</p>
        <aui-availability-picker .proposal=${draft}
          @aui-availability-change-requested=${changeDuration} @aui-availability-selection-requested=${choosePicker}></aui-availability-picker>
        <div class="workday-actions">
          <button type="button" class="primary" ?disabled=${!selected} @click=${confirm}>Record sample time</button>
          <p id="workday-time-feedback" role="status" tabindex="-1">${message}</p>
        </div>
        <details class="workday-availability"><summary>Attendee availability grid</summary>
          <aui-schedule-grid label="Availability by attendee" .schedule=${makeSchedule(draft)}
            @aui-schedule-grid-slot-select-requested=${chooseGrid}></aui-schedule-grid>
        </details>
        <p><a href="../dispatch-date-duration/">Set a handoff date and duration</a></p>
      </section>`, root);
  }

  paint();
}

const root = document.getElementById('dispatch-agenda');
if (root) {
  setLocaleContext(root, { timeZone });
  mount(root);
}
