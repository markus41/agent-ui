import { html, nothing } from 'lit';
import '../../../packages/core/dist/components/app-host/app-host.js';
import '../../../packages/core/dist/components/meeting-brief/meeting-brief.js';
import '../../../packages/core/dist/components/status-pill/status-pill.js';
import '../../../packages/core/dist/components/transcript-viewer/transcript-viewer.js';
import type { discoveryMeetings } from '../../../examples/mcp-workspace/discovery-meetings.mjs';
import { eventText } from './workspace-browser.ts';

export type DiscoveryMeeting = (typeof discoveryMeetings)[number];
type Room = 'closed' | 'open' | 'unavailable';
type Detail = {
  meeting: DiscoveryMeeting;
  room: Room;
  time: number;
  audioFailed: boolean;
  setRoom: (room: Room) => void;
  seek: (time: number) => void;
  audioUnavailable: () => void;
  returnToDirectory: () => void;
};

const roomDocument = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Returns interview room</title>
<style>
:root{color-scheme:light dark;font:1rem/1.5 system-ui,sans-serif}
body{margin:0;background:Canvas;color:CanvasText;padding:1rem}
h2,p{margin:0 0 .5rem}
</style>
<main><h2>Sample room connected</h2><p>Nia Okafor and Jamie Chen are on the agenda.</p>
<p>This local room uses the recorded sample transcript. Its host requests no device access.</p></main></html>`;

function session(detail: Detail) {
  const { meeting, room, setRoom } = detail;
  if (meeting.status !== 'In progress') return nothing;
  const closed = room === 'closed';
  const open = room === 'open';
  return html`<section class="meeting-pane" aria-labelledby="meeting-room-heading">
    <h3 id="meeting-room-heading" tabindex="-1">Sample meeting room</h3>
    <p class="muted">The sample room uses an existing transcript and requests no microphone or camera access.</p>
    ${closed ? html`<div><button class="primary" type="button" id="meeting-join"
      @click=${() => setRoom('open')}>Join sample room</button></div>` : html`
      <aui-app-host
        .resourceUri=${'ui://aui/sample-meeting/' + meeting.id}
        .appName=${meeting.brief.title} .appSource=${'Local Discovery fixture'}
        .mode=${open ? 'sandboxed-iframe' : 'structured'} .appDocument=${open ? roomDocument : ''}
        @aui-app-load-failed=${() => setRoom('unavailable')}>
        <p slot="summary">The embedded room is unavailable. You can still read the source transcript below.</p>
      </aui-app-host>
      <div class="discovery-capture-actions">
        <button type="button" @click=${() => setRoom('closed')}>Leave sample room</button>
        ${open ? html`<button type="button" @click=${() => setRoom('unavailable')}>Simulate room unavailable</button>`
          : html`<button type="button" @click=${() => setRoom('open')}>Retry sample room</button>`}
      </div>`}
  </section>`;
}

function transcript(detail: Detail) {
  const { meeting, room, audioFailed, time, seek, audioUnavailable } = detail;
  if (!meeting.turns.length) return html`<p>The meeting is scheduled. Its agenda is available above.</p>`;
  const recording = meeting.recording;
  function seekTurn(event: Event) {
    const turn = meeting.turns.find(item => item.id === eventText(event, 'turnId'));
    if (!turn) return;
    const audio = document.getElementById('discovery-meeting-recording');
    if (audio instanceof HTMLAudioElement && Number.isFinite(audio.duration)) audio.currentTime = turn.start;
    seek(turn.start);
  }
  function sync(event: Event) {
    if (event.currentTarget instanceof HTMLAudioElement) seek(event.currentTarget.currentTime);
  }
  return html`<section class="meeting-pane discovery-outcome-transcript" aria-labelledby="meeting-transcript-heading">
    <h3 id="meeting-transcript-heading" tabindex="-1">Source transcript</h3>
    ${recording && !audioFailed ? html`
      <audio id="discovery-meeting-recording" controls preload="metadata"
        src=${'../conversation-media/' + recording} aria-label="West Dock recording"
        @timeupdate=${sync} @error=${audioUnavailable}></audio>
      <div><button type="button" @click=${audioUnavailable}>Simulate recording unavailable</button></div>`
      : html`<p class="muted">${audioFailed || room === 'unavailable' ? 'Recording unavailable. The transcript is still readable.'
          : 'This sample includes the transcript.'}</p>`}
    <aui-transcript-viewer label=${meeting.brief.title + ' transcript'} .turns=${meeting.turns} .currentTime=${time}
      @aui-transcript-viewer-seek-requested=${seekTurn}></aui-transcript-viewer>
  </section>`;
}

export function meetingDetail(detail: Detail) {
  const { meeting, returnToDirectory } = detail;
  return html`<section aria-labelledby="meeting-record-title" class="meeting-record">
    <div><button type="button" @click=${returnToDirectory}>Back to meetings</button></div>
    <header class="meeting-record-title">
      <h2 id="meeting-record-title" tabindex="-1">${meeting.brief.title}</h2>
      <aui-status-pill .label=${meeting.status} .tone=${meeting.status === 'Recorded' ? 'success' : 'info'}></aui-status-pill>
    </header>
    <aui-meeting-brief .brief=${meeting.brief} disabled></aui-meeting-brief>
    ${session(detail)}
    ${transcript(detail)}
  </section>`;
}
