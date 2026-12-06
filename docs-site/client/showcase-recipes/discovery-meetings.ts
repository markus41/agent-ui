import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/filter-bar/filter-bar.js';
import '../../../packages/core/dist/components/meeting-list/meeting-list.js';
import { RecordList } from '../../../packages/core/dist/components/record-list/record-list.js';
import { discoveryMeetings, meetingStatuses } from '../../../examples/mcp-workspace/discovery-meetings.mjs';
import { eventText, focusControl } from './workspace-browser.ts';
import { meetingDetail, type DiscoveryMeeting } from './discovery-meeting-detail.ts';

const all = meetingStatuses[0];
const calendarRange = { start: '2026-12-07T00:00:00Z', end: '2026-12-13T00:00:00Z' };
const people = (meeting: DiscoveryMeeting) => meeting.brief.attendees.map(attendee => attendee.name).join(', ');
const dateNames = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const meetingIndex = new Map<string, DiscoveryMeeting>(discoveryMeetings.map(meeting => [meeting.id, meeting]));

function mount(root: HTMLElement) {
  const initial = new URLSearchParams(location.search);
  let query = initial.get('query') ?? '';
  let status = meetingStatuses.find(item => item === initial.get('status')) ?? all;
  let date = initial.get('date') ?? '';
  let current = meetingIndex.get(initial.get('meeting') ?? '');
  let room: 'closed' | 'open' | 'unavailable' = 'closed';
  let audioFailed = false;
  let time = -1;

  function saveLocation() {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries({ query, date, status: status === all ? '' : status, meeting: current?.id ?? '' })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    history.replaceState(history.state, '', url);
  }

  function choose(id: string) {
    const meeting = meetingIndex.get(id);
    if (!meeting) return;
    current = meeting;
    room = 'closed';
    audioFailed = false;
    time = -1;
    saveLocation();
    paint();
    focusControl(root, 'meeting-record-title');
  }

  async function returnToDirectory() {
    current = undefined;
    saveLocation();
    paint();
    const list = root.querySelector('aui-record-list');
    if (list instanceof RecordList) {
      await list.updateComplete;
      const control = list.shadowRoot?.querySelector<HTMLButtonElement>('[part="select"][aria-current="true"]');
      if (control) {
        control.focus();
        return;
      }
    }
    focusControl(root, 'meeting-search');
  }

  function filters() {
    const term = query.trim().toLowerCase();
    return discoveryMeetings.filter(meeting => (!date || meeting.date === date) &&
      `${meeting.brief.title} ${people(meeting)} ${meeting.organizer}`.toLowerCase().includes(term));
  }

  function update(event: Event, field: 'query' | 'date') {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    if (field === 'query') query = event.currentTarget.value;
    else date = event.currentTarget.value;
    saveLocation();
    paint();
  }

  function reset() {
    query = date = '';
    status = all;
    saveLocation();
    paint();
    focusControl(root, 'meeting-search');
  }

  function selectStatus(event: Event) {
    const selected = meetingStatuses.find(item => item === eventText(event, 'id'));
    if (!selected) return;
    status = selected;
    saveLocation();
    paint();
  }

  function setRoom(next: typeof room) {
    room = next;
    paint();
    focusControl(root, next === 'open' ? 'meeting-room-heading' :
      next === 'unavailable' ? 'meeting-transcript-heading' : 'meeting-join');
  }

  function seek(next: number) {
    time = next;
    paint();
  }

  function audioUnavailable() {
    audioFailed = true;
    paint();
    focusControl(root, 'meeting-transcript-heading');
  }

  function directory() {
    const matches = filters();
    const results = matches.filter(meeting => status === all || meeting.status === status);
    const options = meetingStatuses.map(label => ({
      id: label, label, count: label === all ? matches.length : matches.filter(meeting => meeting.status === label).length,
    }));
    const records = results.map(meeting => ({
      id: meeting.id, title: meeting.brief.title, kind: meeting.status, note: people(meeting),
      meta: dateNames.format(new Date(meeting.brief.start)),
    }));
    return html`<section ?hidden=${Boolean(current)} aria-label="Meeting directory" class="meeting-directory">
      <div class="meeting-filters">
        <label for="meeting-search">Meeting title or participant
          <input type="search" id="meeting-search" .value=${query} @input=${(event: Event) => update(event, 'query')}></label>
        <label for="meeting-date">Date
          <input type="date" id="meeting-date" .value=${date} @input=${(event: Event) => update(event, 'date')}></label>
        <button type="button" @click=${reset}>Clear filters</button>
      </div>
      <aui-filter-bar label="Meeting status" .options=${options} .selected=${status} @aui-filter-selected=${selectStatus}></aui-filter-bar>
      <p role="status" class="muted">${results.length} ${results.length === 1 ? 'meeting' : 'meetings'}</p>
      ${results.length ? html`<aui-record-list label="Meeting results" .records=${records} selectable
        @aui-record-list-activated=${(event: Event) => choose(eventText(event, 'id'))}></aui-record-list>`
      : html`<p>No meetings match. Change the search, date, or status.</p>`}
      ${results.length ? html`<details class="meeting-schedule">
        <summary>Calendar details</summary>
        <aui-meeting-list label="Sample meeting schedule" .range=${calendarRange} disabled
          .meetings=${results.map(meeting => ({
            key: meeting.id, subject: meeting.brief.title, start: meeting.brief.start,
            end: meeting.brief.end, isOrganizer: false, organizerName: meeting.organizer,
          }))}></aui-meeting-list>
      </details>` : nothing}
    </section>`;
  }

  function paint() {
    render(html`
      ${directory()}
      ${current ? meetingDetail({ meeting: current, room, time, audioFailed, setRoom, seek, audioUnavailable, returnToDirectory }) : nothing}
    `, root);
  }

  paint();
}

const root = document.getElementById('discovery-meetings');
if (root) mount(root);
