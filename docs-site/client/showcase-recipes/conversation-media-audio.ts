import { AudioPlayback, type AudioCue } from '../../../packages/core/dist/components/audio-playback/audio-playback.js';
import { westDockCues } from '../../../examples/mcp-workspace/discovery-capture.mjs';

const note = new URL('west-dock-note.mp3', document.baseURI);
export const sampleCues: readonly AudioCue[] = westDockCues;

export function connectAudio(player: AudioPlayback, audio: HTMLAudioElement, status: HTMLElement) {
  let objectUrl = '';
  let cues: readonly AudioCue[] = [];
  let recordedDuration = 0;
  const durationOf = () => Number.isFinite(audio.duration) ? audio.duration : recordedDuration;

  const sync = () => {
    const duration = durationOf();
    if (!Number.isFinite(duration) || duration <= 0) return;
    player.durationSeconds = duration;
    player.positionSeconds = Math.min(audio.currentTime, duration);
    player.playing = !audio.paused && !audio.ended;
    player.cues = cues.filter(cue => cue.startSeconds < duration);
    player.state = 'ready';
  };
  const clear = () => {
    recordedDuration = 0;
    player.state = 'empty';
    player.cues = [];
    player.durationSeconds = 0;
    player.positionSeconds = 0;
    player.playing = false;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = '';
    }
  };
  const load = (file: Blob | 'sample', duration = 0) => {
    clear();
    recordedDuration = duration;
    if (file !== 'sample') objectUrl = URL.createObjectURL(file);
    player.label = file === 'sample' ? 'Sample voice note' : 'Local recording';
    player.state = 'loading';
    cues = file === 'sample' ? sampleCues : [];
    audio.src = objectUrl || note.href;
  };

  for (const name of ['loadedmetadata', 'durationchange', 'timeupdate', 'play', 'pause', 'ended', 'seeked']) {
    audio.addEventListener(name, sync);
  }
  audio.addEventListener('error', () => {
    if (!audio.hasAttribute('src')) return;
    player.state = 'error';
    status.textContent = 'Audio could not load. Discard the recording and try again.';
  });
  window.addEventListener('pagehide', event => { if (!event.persisted) clear(); });
  player.addEventListener('aui-audio-playback-toggle-requested', event => {
    if (!(event instanceof CustomEvent) || typeof event.detail?.playing !== 'boolean') return;
    if (!event.detail.playing) { audio.pause(); return; }
    void audio.play().catch(() => {
      status.textContent = 'Could not play the recording. Try Play again.';
      sync();
    });
  });
  player.addEventListener('aui-audio-playback-seek-requested', event => {
    if (!(event instanceof CustomEvent)) return;
    const time = event.detail?.positionSeconds;
    if (typeof time !== 'number' || time < 0 || time > durationOf()) return;
    audio.currentTime = time;
    sync();
  });
  return { load, clear };
}

export { AudioPlayback };
