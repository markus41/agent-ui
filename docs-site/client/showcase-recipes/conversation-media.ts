import { AudioPlayback, connectAudio, sampleCues } from './conversation-media-audio.js';
import { mountHandoffRun } from './conversation-media-run.js';

type Source = 'sample' | 'microphone';
type Capture =
  | { kind: 'idle' }
  | { kind: 'starting'; source: Source }
  | { kind: 'recording'; source: 'sample' }
  | { kind: 'recording'; source: 'microphone'; recorder: MediaRecorder; stream: MediaStream }
  | { kind: 'transcribing' }
  | { kind: 'failed' }
  | { kind: 'draft' };

const wait = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));
const readButton = (id: string) => {
  const el = document.getElementById(id);
  return el instanceof HTMLButtonElement ? el : null;
};
const stopStream = (stream: MediaStream) => stream.getTracks().forEach(track => track.stop());

function mount() {
  const player = document.querySelector('aui-audio-playback');
  const audio = document.getElementById('voice-audio');
  const status = document.getElementById('voice-status');
  const source = document.getElementById('voice-source');
  const fault = document.getElementById('voice-fault');
  const draft = document.getElementById('voice-draft');
  const field = document.getElementById('voice-text');
  const record = readButton('voice-record');
  const hold = readButton('voice-hold');
  const discard = readButton('voice-reset');
  const save = readButton('voice-save');
  const startRun = readButton('voice-start-run');
  if (!(player instanceof AudioPlayback) || !(audio instanceof HTMLAudioElement) || !(source instanceof HTMLSelectElement)
    || !(fault instanceof HTMLInputElement) || !(field instanceof HTMLTextAreaElement)
    || !status || !draft || !record || !hold || !discard || !save || !startRun) return;

  const transport = connectAudio(player, audio, status);
  const run = mountHandoffRun();
  let capture: Capture = { kind: 'idle' };
  let saved = '';
  let held = false;

  const paint = (message: string) => {
    status.textContent = message;
    const active = capture.kind === 'starting' || capture.kind === 'recording';
    source.disabled = active || capture.kind === 'transcribing';
    record.textContent = active ? 'Stop recording' : capture.kind === 'failed' ? 'Retry transcription' : 'Start recording';
    record.setAttribute('aria-disabled', String(capture.kind === 'transcribing' || held));
    hold.setAttribute('aria-disabled', String((active && !held) || capture.kind === 'transcribing' || capture.kind === 'failed'));
    hold.setAttribute('aria-pressed', String(held));
    discard.hidden = capture.kind !== 'draft' && capture.kind !== 'failed';
    draft.hidden = capture.kind !== 'draft' && capture.kind !== 'transcribing' && capture.kind !== 'failed';
    field.readOnly = capture.kind === 'transcribing';
    save.disabled = capture.kind !== 'draft';
    startRun.disabled = capture.kind !== 'draft' || !saved;
  };

  const prepareDraft = (text: string) => {
    capture = { kind: 'draft' };
    field.value = text;
    paint(text ? 'Transcript ready to review.' : 'Recording ready. Add a transcript to draft a handoff.');
  };

  const transcribe = async (fail: boolean) => {
    const job: Capture = { kind: 'transcribing' };
    capture = job;
    field.value = '';
    paint('Transcribing the sample…');
    await wait(480);
    if (capture !== job) return;
    field.value = sampleCues[0].text;
    paint('Partial transcript is available.');
    await wait(720);
    if (capture !== job) return;
    if (fail) {
      capture = { kind: 'failed' };
      paint('Transcription was interrupted. Retry to finish the sample.');
      return;
    }
    prepareDraft(sampleCues.map(cue => cue.text).join(' '));
  };

  const captureMicrophone = async () => {
    const request: Capture = { kind: 'starting', source: 'microphone' };
    capture = request;
    paint('Waiting for microphone permission…');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (capture !== request) { stopStream(stream); return; }
      const recorder = new MediaRecorder(stream);
      const session: Capture = { kind: 'recording', source: 'microphone', recorder, stream };
      const chunks: Blob[] = [];
      const startedAt = performance.now();
      recorder.addEventListener('dataavailable', event => {
        if (event.data.size) chunks.push(event.data);
      });
      recorder.addEventListener('stop', () => {
        stopStream(session.stream);
        if (capture !== session) return;
        const file = new Blob(chunks, { type: recorder.mimeType });
        const duration = (performance.now() - startedAt) / 1000;
        if (!file.size || duration < 0.2) {
          capture = { kind: 'idle' };
          paint('Recording was too short. Speak briefly before stopping.');
          return;
        }
        transport.load(file, duration);
        prepareDraft('');
      });
      recorder.start();
      capture = session;
      paint('Recording from your microphone.');
    } catch {
      if (stream) stopStream(stream);
      if (capture !== request) return;
      capture = { kind: 'idle' };
      paint('Microphone unavailable. Check its permissions or choose Fictional sample.');
    }
  };

  const start = () => {
    if (capture.kind !== 'idle' && capture.kind !== 'draft') return;
    transport.clear();
    saved = '';
    field.value = '';
    if (source.value === 'microphone') {
      void captureMicrophone();
      return;
    }
    capture = { kind: 'recording', source: 'sample' };
    paint('Recording the fictional sample.');
  };

  const stop = () => {
    held = false;
    if (capture.kind === 'starting') {
      capture = { kind: 'idle' };
      paint('Recording canceled.');
    } else if (capture.kind === 'recording' && capture.source === 'microphone') {
      if (capture.recorder.state === 'recording') capture.recorder.stop();
    } else if (capture.kind === 'recording') {
      transport.load('sample');
      const fail = fault.checked;
      fault.checked = false;
      void transcribe(fail);
    } else {
      hold.setAttribute('aria-pressed', 'false');
    }
  };

  const reset = () => {
    if (capture.kind === 'recording' && capture.source === 'microphone') {
      stopStream(capture.stream);
    }
    capture = { kind: 'idle' };
    held = false;
    saved = '';
    field.value = '';
    transport.clear();
    paint('Ready to record.');
  };

  record.addEventListener('click', () => {
    if (held) return;
    if (capture.kind === 'failed') void transcribe(false);
    else if (capture.kind === 'recording' || capture.kind === 'starting') stop();
    else start();
  });

  const beginHold = () => {
    if (held || hold.getAttribute('aria-disabled') === 'true') return;
    held = true;
    start();
  };
  const endHold = () => { if (held) stop(); };
  hold.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    hold.setPointerCapture(event.pointerId);
    beginHold();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) hold.addEventListener(name, endHold);
  hold.addEventListener('keydown', event => {
    if (event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) beginHold();
  });
  hold.addEventListener('keyup', event => {
    if (event.key === ' ') { event.preventDefault(); endHold(); }
  });

  player.addEventListener('aui-state-action', event => {
    if (!(event instanceof CustomEvent)) return;
    if (event.detail?.state === 'empty') source.focus();
    if (event.detail?.state === 'error') { reset(); record.focus(); }
  });
  discard.addEventListener('click', () => { reset(); record.focus(); });
  source.addEventListener('change', reset);
  window.addEventListener('pagehide', reset);
  field.addEventListener('input', () => {
    if (!saved) return;
    saved = '';
    paint('Transcript changed. Save the draft before starting a handoff.');
  });
  save.addEventListener('click', () => {
    saved = field.value.trim();
    paint(saved ? 'Draft saved on this page.' : 'Add transcript text before saving.');
  });
  startRun.addEventListener('click', () => { if (saved) run?.(saved); });
  paint('Ready to record.');
}

mount();
