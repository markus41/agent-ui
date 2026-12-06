import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/progress/progress.js';
import { sampleCaptureFiles, westDockCues } from '../../../examples/mcp-workspace/discovery-capture.mjs';
import { audioAccept, captureError, checkAudio, readTranscript, transcriptAccept } from './discovery-capture-formats.ts';
import { focusControl } from './workspace-browser.ts';

type Audio = { source: 'sample' | 'local'; name: string; url: string };
type Transcript = { name: string; copy: string };
type Asset<T> = { revision: number; value?: T; error: string; running: boolean };

const sampleAudio = new URL('../conversation-media/west-dock-note.mp3', document.baseURI).href;
const sampleTranscript = { name: sampleCaptureFiles[1].name, copy: westDockCues.map(cue => cue.text).join('\n') };

function selected(event: Event) {
  if (!(event.currentTarget instanceof HTMLInputElement)) return undefined;
  const file = event.currentTarget.files?.[0];
  event.currentTarget.value = '';
  return file;
}

function reset<T>(asset: Asset<T>, value?: T) {
  asset.revision++;
  asset.running = false;
  asset.error = '';
  asset.value = value;
}

export function mountInputs(root: HTMLElement) {
  const audio: Asset<Audio> = { revision: 0, error: '', running: false };
  const transcript: Asset<Transcript> = { revision: 0, error: '', running: false };
  let transcriptProgress = 0;
  let job: 'idle' | 'working' | 'finished' | 'failed' = 'idle';
  let timer: number | undefined;

  function clearJob() {
    window.clearInterval(timer);
    job = 'idle';
    transcriptProgress = 0;
  }

  function releaseAudio() {
    if (audio.value?.source === 'local') URL.revokeObjectURL(audio.value.url);
  }

  async function read<T, Read>(asset: Asset<T>, load: () => Promise<Read>, failure: string, accept: (value: Read) => void) {
    const revision = ++asset.revision;
    asset.running = true;
    asset.error = '';
    paint();
    try {
      const value = await load();
      if (asset.revision === revision) accept(value);
    } catch (error) {
      if (asset.revision === revision) asset.error = captureError(error, failure);
    } finally {
      if (asset.revision === revision) asset.running = false;
      paint();
    }
  }

  function openAudio(event: Event) {
    const file = selected(event);
    if (!file) return;
    void read(audio, async () => {
      await checkAudio(file);
      return file;
    }, 'Could not read this audio file. Choose another copy.', (accepted) => {
      releaseAudio();
      clearJob();
      audio.value = { source: 'local', name: accepted.name, url: URL.createObjectURL(accepted) };
    });
  }

  function openTranscript(event: Event) {
    const file = selected(event);
    if (!file) return;
    void read(transcript, async () => ({ name: file.name, copy: await readTranscript(file) }),
      'Could not read this transcript as UTF-8. Choose another copy.', value => { transcript.value = value; });
  }

  function loadSample() {
    releaseAudio();
    clearJob();
    reset(audio, { source: 'sample', name: sampleCaptureFiles[0].name, url: sampleAudio });
    reset(transcript, sampleTranscript);
    paint();
  }

  function audioError(event: Event) {
    if (!(event.currentTarget instanceof HTMLAudioElement) || event.currentTarget.src !== audio.value?.url) return;
    releaseAudio();
    clearJob();
    audio.value = undefined;
    audio.error = 'The browser could not play this audio file. Choose another copy.';
    paint();
  }

  function transcribe() {
    if (audio.value?.source !== 'sample' || job === 'working') return;
    job = 'working';
    transcriptProgress = 0;
    paint();
    timer = window.setInterval(() => {
      transcriptProgress++;
      if (transcriptProgress === 4) {
        window.clearInterval(timer);
        job = 'finished';
        if (!transcript.value && !transcript.running) transcript.value = sampleTranscript;
      }
      paint();
    }, 650);
  }

  function fail() {
    if (job !== 'working') return;
    window.clearInterval(timer);
    job = 'failed';
    paint();
    focusControl(root, 'discovery-transcribe');
  }

  function audioPanel() {
    return html`<div class="discovery-capture-panel">
      <label for="discovery-audio">Audio file</label>
      <p id="discovery-audio-formats">MP3 or WAV, up to 10 MB.</p>
      <input id="discovery-audio" type="file" accept=${audioAccept} aria-invalid=${Boolean(audio.error)}
        aria-describedby=${audio.error ? 'discovery-audio-formats discovery-audio-error' : 'discovery-audio-formats'}
        @change=${openAudio}>
      ${audio.running || audio.value ? html`<p class="discovery-file-name" role="status">${audio.running ? 'Checking audio…' : audio.value?.name}</p>` : nothing}
      ${audio.error ? html`<p role="alert" id="discovery-audio-error">${audio.error}</p>` : nothing}
      ${audio.value ? html`<audio controls preload="metadata" aria-label="Imported audio"
        .src=${audio.value.url} @error=${audioError}></audio>` : nothing}
    </div>`;
  }

  function transcriptPanel() {
    return html`<div class="discovery-capture-panel">
      <label for="discovery-transcript-file">Transcript file</label>
      <p id="discovery-transcript-formats">UTF-8 TXT or WebVTT, up to 160 KB.</p>
      <input id="discovery-transcript-file" type="file" accept=${transcriptAccept} aria-invalid=${Boolean(transcript.error)}
        aria-describedby=${transcript.error ? 'discovery-transcript-formats discovery-transcript-error' : 'discovery-transcript-formats'}
        @change=${openTranscript}>
      ${transcript.running ? html`<p role="status">Reading transcript…</p>` : nothing}
      ${transcript.error ? html`<p role="alert" id="discovery-transcript-error">${transcript.error}</p>` : nothing}
      ${transcript.value ? html`<details open><summary>${transcript.value.name}</summary>
        <pre class="discovery-imported-transcript">${transcript.value.copy}</pre>
      </details>` : nothing}
    </div>`;
  }

  function transcriptionPanel() {
    const messages = {
      idle: 'Transcription runs on the built-in audio. Your imported files stay as they are.',
      working: 'Transcribing sample audio…',
      finished: 'Sample transcription finished.',
      failed: 'Sample transcription stopped. You can still play the audio and read any transcript you already loaded.',
    };
    const action = job === 'failed' ? 'Retry sample transcription' : 'Run sample transcription';
    return html`<section class="discovery-capture-panel discovery-sample-job" aria-label="Sample transcription">
      <p role="status">${messages[job]}</p>
      ${job === 'idle' ? nothing : html`<aui-progress label="Sample transcription progress"
        .value=${transcriptProgress} .max=${4}></aui-progress>`}
      <div class="discovery-capture-actions">
        <button id="discovery-transcribe" type="button" aria-disabled=${job === 'working'} @click=${transcribe}>${action}</button>
        ${job === 'working' ? html`<button type="button" @click=${fail}>Simulate transcription failure</button>` : nothing}
      </div>
    </section>`;
  }

  function paint() {
    render(html`<h2>Audio and transcript</h2>
      <p>Open a recording or a transcript from this device. Files stay in this page and are cleared on reload.</p>
      <div><button type="button" @click=${loadSample}>Load West Dock sample files</button></div>
      <div class="discovery-capture-inputs">${audioPanel()}${transcriptPanel()}</div>
      ${audio.value?.source === 'sample' ? transcriptionPanel() : nothing}`, root);
  }

  window.addEventListener('pagehide', event => {
    if (!event.persisted) releaseAudio();
  });
  paint();
}
