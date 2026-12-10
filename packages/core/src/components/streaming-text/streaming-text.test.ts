import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './streaming-text.js';
import {
  STREAMING_TEXT_RENDER_LIMIT,
  StreamingTextEntry,
  type StreamingText,
} from './streaming-text.js';
import styles from './streaming-text.css?inline';

afterEach(() => clearLocaleContext(document));

async function mount(props: Partial<StreamingText> = {}): Promise<StreamingText> {
  const el = document.createElement('aui-streaming-text') as StreamingText;
  Object.assign(el, { label: 'Research summary', text: 'The first finding.', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('StreamingText element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders response content as inert plain text', async () => {
    const el = await mount({ text: '<img src=x onerror=alert(1)> **not Markdown**' });
    expect(el.shadowRoot?.querySelector('.text')?.textContent).toBe('<img src=x onerror=alert(1)> **not Markdown**');
    expect(el.shadowRoot?.querySelector('img, strong')).toBeNull();
  });

  it('does not announce content already present at mount', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');
  });

  it('coalesces token updates until a natural boundary', async () => {
    const el = await mount({ text: 'Risk', state: 'streaming' });
    el.text = 'Risk is';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');

    el.text = 'Risk is concentrated.';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('is concentrated.');
  });

  it('flushes the unannounced tail when streaming completes', async () => {
    const el = await mount({ text: 'Risk', state: 'streaming' });
    el.text = 'Risk remains concentrated';
    await el.updateComplete;
    el.state = 'ready';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('remains concentrated Response complete.');
  });

  it('does not carry text appended before streaming into the live announcement', async () => {
    const el = await mount({ text: 'Risk' });
    el.text = 'Risk from the existing response';
    await el.updateComplete;
    el.state = 'streaming';
    await el.updateComplete;
    el.text = 'Risk from the existing response is concentrated';
    await el.updateComplete;
    el.state = 'ready';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('is concentrated Response complete.');
  });

  it('clears an unannounced streaming tail when streaming is interrupted', async () => {
    const el = await mount({ text: 'Risk', state: 'streaming' });
    el.text = 'Risk remains';
    await el.updateComplete;
    el.state = 'offline';
    await el.updateComplete;
    el.state = 'streaming';
    await el.updateComplete;
    el.text = 'Risk remains elevated';
    await el.updateComplete;
    el.state = 'ready';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('elevated Response complete.');
  });

  it('announces a non-append revision without repeating the response', async () => {
    const el = await mount({ state: 'streaming' });
    el.text = 'A corrected finding.';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('The response was revised.');
  });

  it('bounds rendered aggregate text without changing the host-owned value', async () => {
    const prefix = 'earlier content ';
    const tail = 'x'.repeat(STREAMING_TEXT_RENDER_LIMIT);
    const text = prefix + tail;
    const el = await mount({ text });
    const content = el.shadowRoot?.querySelector('.content');

    expect(el.text).toBe(text);
    expect(el.shadowRoot?.querySelector('.text')?.textContent).toBe(tail);
    expect(el.shadowRoot?.querySelector('.truncation')?.textContent).toContain(
      'Earlier response text is omitted',
    );
    expect(content?.getAttribute('aria-describedby')).toBe('streaming-text-truncation');
  });

  it('does not reserve truncation space for an untruncated response', async () => {
    const el = await mount({ text: 'The full response remains visible.' });
    expect(el.shadowRoot?.querySelector('.truncation')?.hasAttribute('hidden')).toBe(true);
    expect(styles).toMatch(/\.truncation\[hidden\]\s*\{[^}]*display:\s*none;/);
  });

  it('announces when the rendered response first becomes truncated', async () => {
    const el = await mount({ text: 'Risk', state: 'streaming' });
    el.text = `Risk${'x'.repeat(STREAMING_TEXT_RENDER_LIMIT * 2)}`;
    await el.updateComplete;

    const announcement = el.shadowRoot?.querySelector('.announcement')?.textContent ?? '';
    expect(announcement).toBe(
      'Earlier response text is omitted from this live view; the most recent portion is shown.',
    );
    expect(el.shadowRoot?.querySelector('.text')?.textContent?.length).toBe(STREAMING_TEXT_RENDER_LIMIT);
  });

  it('bounds announcements for an adversarial single-chunk update', async () => {
    const el = await mount({
      text: `Risk${'x'.repeat(STREAMING_TEXT_RENDER_LIMIT)}`,
      state: 'streaming',
    });
    el.text += 'y'.repeat(STREAMING_TEXT_RENDER_LIMIT * 2);
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe(
      'A large response update arrived. Read it in the response.',
    );
    expect(el.shadowRoot?.querySelector('.text')?.textContent?.length).toBe(STREAMING_TEXT_RENDER_LIMIT);
  });

  it('does not announce detached updates after reconnecting', async () => {
    const el = await mount({ text: 'Risk', state: 'streaming' });
    el.text = 'Risk increased.';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('increased.');

    el.remove();
    el.text = 'Risk increased. This arrived while detached.';
    await el.updateComplete;
    document.body.append(el);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');

    el.text += ' Reconnected safely.';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('Reconnected safely.');
  });

  it('retains received text in loading, streaming, and offline states', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.text')?.textContent).toBe('The first finding.');
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
      expect(el.shadowRoot?.querySelector('.root')?.getAttribute('aria-busy')).toBe(state === 'streaming' ? 'true' : null);
    }
  });

  it('uses honest empty and error states', async () => {
    const empty = await mount({ text: '' });
    expect(empty.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');

    const unnamed = await mount({ label: '' });
    expect(unnamed.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('localizes state and live-announcement copy while preserving response text', async () => {
    setLocaleContext(document, {
      messages: ({ id, values, defaultMessage }) => ({
        'streamingText.state.offline.title': 'Lokale Offline-Antwort',
        'streamingText.state.offline.detail': 'Lokales Offline-Detail',
        'streamingText.state.empty.title': 'Lokale leere Antwort',
        'streamingText.state.empty.detail': 'Lokales leeres Detail',
        'streamingText.state.empty.action': 'Lokale Startaktion',
        'streamingText.announcement.revised': 'Lokale Überarbeitung.',
        'streamingText.announcement.completeWithTail': `Fertig: ${values['tail']}`,
      }[id] ?? defaultMessage),
    });

    const offline = await mount({ state: 'offline', text: 'Host-authored response.' });
    expect(offline.shadowRoot?.querySelector('.notice-title')?.textContent).toBe('Lokale Offline-Antwort');
    expect(offline.shadowRoot?.querySelector('.state-notice')?.getAttribute('aria-label')).toBe(
      'Lokale Offline-Antwort. Lokales Offline-Detail',
    );
    expect(offline.shadowRoot?.querySelector('.text')?.textContent).toBe('Host-authored response.');

    const empty = await mount({ text: '' });
    expect(empty.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Lokale leere Antwort');
    expect(empty.shadowRoot?.querySelector('.state-action')?.textContent).toBe('Lokale Startaktion');

    const streaming = await mount({ state: 'streaming', text: 'Original' });
    streaming.text = 'Revised';
    await streaming.updateComplete;
    expect(streaming.shadowRoot?.querySelector('.announcement')?.textContent).toBe('Lokale Überarbeitung.');
  });
});

describe('StreamingText catalog entry', () => {
  it('declares every state, described prop, and adaptation part', () => {
    for (const state of REQUIRED_STATES) expect(StreamingTextEntry.states[state]).toBeDefined();
    for (const schema of Object.values(StreamingTextEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(StreamingTextEntry.events).toEqual({});
    expect(StreamingTextEntry.acceptsChildren).toBe(false);
    expect([...StreamingTextEntry.parts].sort()).toEqual(
      [
      'caret',
      'content',
      'heading',
      'label',
      'root',
      'state',
      'state-action',
      'state-glyph',
      'text',
      'truncation',
    ].sort(),
    );
  });
});


describe('StreamingText state design', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the label over the response panel while loading', async () => {
    const el = await mount({ text: '', state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelector('.sk-line')).not.toBeNull();
    expect(skeleton?.querySelector('.sk-block')).not.toBeNull();
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('shows the caret at the end of the growing text while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    const caret = el.shadowRoot?.querySelector<HTMLElement>('.content .caret');
    expect(caret?.hidden).toBe(false);
    expect(caret?.previousElementSibling?.classList.contains('text')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state-notice .state-dots')).not.toBeNull();
  });

  it('keeps the text received under offline and marks it stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.text')?.textContent).toBe('The first finding.');
    expect(el.shadowRoot?.querySelector('.state-notice .state-stale:not([hidden])')).not.toBeNull();
    expect(el.shadowRoot?.querySelector<HTMLElement>('.caret')?.hidden).toBe(true);
  });

  it.each(['empty', 'error'] as const)('gives the %s state its own glyph', async (state) => {
    const el = await mount({ text: '', state });
    expect(el.shadowRoot?.querySelector('[part~="state-glyph"]')).not.toBeNull();
  });
});
