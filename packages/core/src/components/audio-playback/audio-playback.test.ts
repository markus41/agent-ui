import { afterEach, describe, expect, it } from 'vitest';
import { AudioPlayback, AudioPlaybackEntry } from './audio-playback.js';

async function mount() {
  const el = new AudioPlayback();
  el.label = 'Shift note';
  el.durationSeconds = 9.4;
  el.positionSeconds = 0.5;
  el.cues = [{ startSeconds: 0, text: 'The ramp needs a check.' }, { startSeconds: 3, text: 'Ask Casey.' }];
  document.body.append(el);
  await el.updateComplete;
  return el;
}

afterEach(() => document.body.replaceChildren());

describe('AudioPlayback', () => {
  it('emits host requests without changing the acknowledged state', async () => {
    const el = await mount();
    const toggles: unknown[] = [];
    const seeks: unknown[] = [];
    el.addEventListener('aui-audio-playback-toggle-requested', event => {
      if (event instanceof CustomEvent) toggles.push(event.detail);
    });
    el.addEventListener('aui-audio-playback-seek-requested', event => {
      if (event instanceof CustomEvent) seeks.push(event.detail);
    });
    el.shadowRoot?.querySelector<HTMLButtonElement>('[part=playback]')?.click();
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>('[part=cue]')[1]?.click();
    expect(toggles).toEqual([{ playing: true }]);
    expect(seeks).toEqual([{ positionSeconds: 3 }]);
    expect(el.playing).toBe(false);
    expect(el.positionSeconds).toBe(0.5);
  });

  it('follows host progress and marks the correct current cue', async () => {
    const el = await mount();
    el.positionSeconds = 3.4;
    el.playing = true;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('[aria-current=time]')?.textContent).toContain('Ask Casey.');
    expect(el.shadowRoot?.querySelector('[part=playback]')?.textContent).toContain('Pause');
    expect(el.shadowRoot?.querySelector('[part=seek]')?.getAttribute('aria-valuetext')).toBe('0:03 of 0:09');
  });

  it('shows an error instead of a false position when progress exceeds the recording', async () => {
    const el = await mount();
    el.positionSeconds = 10;
    await el.updateComplete;
    expect(el.shadowRoot?.textContent).toContain('Audio is unavailable');
    expect(el.shadowRoot?.querySelector('[part=seek]')).toBeNull();
  });

  it('rejects timestamps that do not increase', () => {
    expect(AudioPlaybackEntry.props.safeParse({
      label: 'Shift note', durationSeconds: 9.4,
      cues: [{ startSeconds: 3, text: 'Second.' }, { startSeconds: 0, text: 'First.' }],
    }).success).toBe(false);
  });
});
