import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './transcript.js';
import {
  TRANSCRIPT_ANNOUNCEMENT_LIMIT,
  TRANSCRIPT_CONTENT_LIMIT,
  TRANSCRIPT_ENTRY_LIMIT,
  TRANSCRIPT_RENDER_LIMIT,
  TranscriptEntryDefinition,
  type Transcript,
  type TranscriptEntry,
} from './transcript.js';
import transcriptStyles from './transcript.css?inline';

afterEach(() => clearLocaleContext(document));

const ENTRIES: TranscriptEntry[] = [
  { id: 'question', speaker: 'user', content: 'Summarize the renewal risk.', at: '9:41 AM' },
  { id: 'scope', speaker: 'system', content: 'Using approved account records.', at: '9:41 AM' },
  { id: 'answer', speaker: 'agent', speakerLabel: 'Renewal assistant', content: 'Two milestones are late.', at: '9:42 AM' },
];

async function mount(props: Partial<Transcript> = {}): Promise<Transcript> {
  const el = document.createElement('aui-transcript') as Transcript;
  Object.assign(el, { label: 'Planning conversation', entries: ENTRIES, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('Transcript element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders host order as an accessible conversation log', async () => {
    const el = await mount();
    const log = el.shadowRoot?.querySelector('[role="log"]');
    const turns = [...(log?.querySelectorAll('.entry') ?? [])];
    expect(log?.tagName).toBe('DIV');
    expect(log?.querySelector('ol.entries')).not.toBeNull();
    expect(log?.getAttribute('aria-labelledby')).toBe('transcript-label');
    expect(turns.map((turn) => turn.getAttribute('data-speaker'))).toEqual(['user', 'system', 'agent']);
  });

  it('renders speaker, time, delivery status, and content in words', async () => {
    const el = await mount();
    const turn = el.shadowRoot?.querySelectorAll('.entry')[2];
    expect(turn?.querySelector('.speaker')?.textContent).toBe('Renewal assistant');
    expect(turn?.querySelector('time')?.textContent).toBe('9:42 AM');
    expect(turn?.querySelector('.status')?.textContent).toBe('Complete');
    expect(turn?.querySelector('.content')?.textContent).toBe('Two milestones are late.');
  });

  it('renders message content as inert plain text', async () => {
    const el = await mount({ entries: [{ id: 'safe', speaker: 'agent', content: '<button>Approve</button> **now**', at: 'now' }] });
    expect(el.shadowRoot?.querySelector('.content')?.textContent).toBe('<button>Approve</button> **now**');
    expect(el.shadowRoot?.querySelector('.content button, .content strong')).toBeNull();
  });

  it('does not announce initial transcript content', async () => {
    const el = await mount({ state: 'streaming', entries: [{ ...ENTRIES[2]!, status: 'streaming' }] });
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');
  });

  it('announces only a changed current streaming turn', async () => {
    const el = await mount({ state: 'streaming', entries: [{ ...ENTRIES[2]!, content: 'Two', status: 'streaming' }] });
    el.entries = [{ ...ENTRIES[2]!, content: 'Two milestones are late.', status: 'streaming' }];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('Renewal assistant: milestones are late.');
  });

  it('bounds a streaming live announcement without replaying the whole appended message', async () => {
    const el = await mount({ state: 'streaming', entries: [{ ...ENTRIES[2]!, content: 'Two', status: 'streaming' }] });
    const appended = ` ${'milestone '.repeat(30)}tail`;
    el.entries = [{ ...ENTRIES[2]!, content: `Two${appended}`, status: 'streaming' }];
    await el.updateComplete;

    const announcement = el.shadowRoot?.querySelector('.announcement')?.textContent ?? '';
    expect(announcement.length).toBeLessThanOrEqual(TRANSCRIPT_ANNOUNCEMENT_LIMIT);
    expect(announcement).toMatch(/^Renewal assistant: milestone/);
    expect(announcement.endsWith('…')).toBe(true);
    expect(announcement).not.toContain('tail');
  });

  it('advances streaming announcement tracking outside streaming without replaying old text', async () => {
    const streaming = [{ ...ENTRIES[2]!, content: 'Two milestones are late.', status: 'streaming' as const }];
    const el = await mount({ state: 'streaming', entries: streaming });
    el.state = 'ready';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');

    el.entries = [{ ...streaming[0]!, content: 'Two milestones are late today.' }];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');

    el.state = 'streaming';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');

    el.entries = [{ ...streaming[0]!, content: 'Two milestones are late today. One is blocked.' }];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('Renewal assistant: One is blocked.');
  });

  it('renders the newest bounded window in host order without taking ownership of the array', async () => {
    const entries = Array.from({ length: TRANSCRIPT_RENDER_LIMIT + 3 }, (_, index): TranscriptEntry => ({
      id: `message-${index}`,
      speaker: index % 2 === 0 ? 'user' : 'agent',
      content: `Message ${index}`,
      at: 'now',
    }));
    const el = await mount({ entries });
    const turns = [...(el.shadowRoot?.querySelectorAll('.entry') ?? [])];

    expect(turns).toHaveLength(TRANSCRIPT_RENDER_LIMIT);
    expect(turns[0]?.querySelector('.content')?.textContent).toBe('Message 3');
    expect(turns.at(-1)?.querySelector('.content')?.textContent).toBe(`Message ${TRANSCRIPT_RENDER_LIMIT + 2}`);
    expect(el.entries).toBe(entries);
    expect(el.shadowRoot?.querySelector('.omission')?.textContent?.trim()).toBe(
      '3 earlier messages are outside this view.',
    );
    expect(el.shadowRoot?.querySelector('ol.entries')?.getAttribute('aria-describedby')).toBe('transcript-omission');
  });

  it('keeps the omission styling part stable when all history is visible', async () => {
    const el = await mount();
    const omission = el.shadowRoot?.querySelector<HTMLElement>('[part="omission"]');
    expect(omission).not.toBeNull();
    expect(omission?.hidden).toBe(true);
    expect(el.shadowRoot?.querySelector('ol.entries')?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('retains known turns during loading, streaming, and offline states', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelectorAll('.entry')).toHaveLength(3);
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
    }
  });

  it('uses empty and error states for absent or invalid records', async () => {
    expect((await mount({ entries: [] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    expect((await mount({ entries: [ENTRIES[0]!, ENTRIES[0]!] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ entries: [{ id: 'bad', speaker: 'agent', content: '', at: 'now' }] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ entries: null as unknown as TranscriptEntry[] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('enforces declarative entry and content limits for direct element consumers', async () => {
    const tooManyEntries = Array.from({ length: TRANSCRIPT_ENTRY_LIMIT + 1 }, (_, index): TranscriptEntry => ({
      id: `message-${index}`,
      speaker: 'agent',
      content: 'Bounded content',
      at: 'now',
    }));
    const tooLongEntry: TranscriptEntry = {
      id: 'oversized',
      speaker: 'agent',
      content: 'x'.repeat(TRANSCRIPT_CONTENT_LIMIT + 1),
      at: 'now',
    };

    const tooMany = await mount({ entries: tooManyEntries });
    expect(tooMany.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(tooMany.shadowRoot?.querySelectorAll('.entry')).toHaveLength(0);

    const tooLong = await mount({ entries: [tooLongEntry] });
    expect(tooLong.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(tooLong.shadowRoot?.querySelectorAll('.entry')).toHaveLength(0);
  });

  it('rejects an oversized entry array before scanning its contents', async () => {
    const entries = new Array<TranscriptEntry>(TRANSCRIPT_ENTRY_LIMIT + 1);
    Object.defineProperty(entries, 0, {
      get(): TranscriptEntry {
        throw new Error('oversized entries must not be scanned');
      },
    });

    const el = await mount({ entries });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('rejects multiple simultaneous streaming turns', async () => {
    const el = await mount({ state: 'streaming', entries: [
      { ...ENTRIES[0]!, status: 'streaming' },
      { ...ENTRIES[2]!, status: 'streaming' },
    ] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('is display-only', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
  });

  it('localizes fallback speakers, statuses, states, and announcements while preserving custom labels', async () => {
    setLocaleContext(document, {
      messages: ({ id, values, defaultMessage }) => ({
        'transcript.speaker.agent': 'Lokaler Agent',
        'transcript.status.streaming': 'Lokale Antwort',
        'transcript.status.complete': 'Lokal vollständig',
        'transcript.announcement.streamingTurn': `${values['speaker']} sagt ${values['content']}`,
        'transcript.state.offline.title': 'Lokales Offline-Gespräch',
        'transcript.state.offline.detail': 'Lokales Offline-Detail',
        'transcript.state.empty.title': 'Lokales leeres Gespräch',
        'transcript.state.empty.detail': 'Lokales leeres Detail',
        'transcript.state.empty.action': 'Lokale Startaktion',
      }[id] ?? defaultMessage),
    });

    const fallback = await mount({
      state: 'streaming',
      entries: [{ id: 'answer', speaker: 'agent', content: 'Host content', at: 'host time', status: 'streaming' }],
    });
    expect(fallback.shadowRoot?.querySelector('.speaker')?.textContent).toBe('Lokaler Agent');
    expect(fallback.shadowRoot?.querySelector('.status')?.textContent).toBe('Lokale Antwort');
    fallback.entries = [{ id: 'answer', speaker: 'agent', content: 'Updated host content', at: 'host time', status: 'streaming' }];
    await fallback.updateComplete;
    expect(fallback.shadowRoot?.querySelector('.announcement')?.textContent).toBe(
      'Lokaler Agent sagt Updated host content',
    );

    const custom = await mount({ entries: [ENTRIES[2]!] });
    expect(custom.shadowRoot?.querySelector('.speaker')?.textContent).toBe('Renewal assistant');
    expect(custom.shadowRoot?.querySelector('.status')?.textContent).toBe('Lokal vollständig');

    const empty = await mount({ entries: [] });
    expect(empty.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Lokales leeres Gespräch');
    expect(empty.shadowRoot?.querySelector('.state-action')?.textContent).toBe('Lokale Startaktion');
  });
});

describe('Transcript catalog entry', () => {
  it('declares every state and describes every prop', () => {
    for (const state of REQUIRED_STATES) expect(TranscriptEntryDefinition.states[state]).toBeDefined();
    for (const schema of Object.values(TranscriptEntryDefinition.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('keeps a display-only host-safe contract with rendered parts', () => {
    expect(TranscriptEntryDefinition.events).toEqual({});
    expect(TranscriptEntryDefinition.acceptsChildren).toBe(false);
    expect([...TranscriptEntryDefinition.parts].sort()).toEqual([
      'content',
      'entries',
      'entry',
      'heading',
      'label',
      'meta',
      'omission',
      'root',
      'speaker',
      'state',
      'state-action',
      'state-glyph',
      'status',
      'time',
    ]);
  });

  it('bounds declarative entry count and message content', () => {
    const baseEntry = { id: 'message', speaker: 'agent' as const, content: 'Hello', at: 'now' };
    const base = { label: 'Conversation', entries: [baseEntry], state: 'ready' as const };

    expect(TranscriptEntryDefinition.props.safeParse(base).success).toBe(true);
    expect(TranscriptEntryDefinition.props.safeParse({
      ...base,
      entries: Array.from({ length: TRANSCRIPT_ENTRY_LIMIT + 1 }, (_, index) => ({
        ...baseEntry,
        id: `message-${index}`,
      })),
    }).success).toBe(false);
    expect(TranscriptEntryDefinition.props.safeParse({
      ...base,
      entries: [{ ...baseEntry, content: 'x'.repeat(TRANSCRIPT_CONTENT_LIMIT + 1) }],
    }).success).toBe(false);
  });

  it('provides a meaningful multi-speaker preview', () => {
    const preview = TranscriptEntryDefinition.preview!.props.entries as TranscriptEntry[];
    expect(preview.map((entry) => entry.speaker)).toEqual(['user', 'system', 'agent']);
  });
});


describe('Transcript state design', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  const skeleton = (el: Transcript): Element | null =>
    el.shadowRoot?.querySelector('.state-skeleton') ?? null;

  it('draws three speaker rows while loading, and no words', async () => {
    const el = await mount({ entries: [], state: 'loading' });
    expect(skeleton(el)?.querySelectorAll('.sk-row > .sk-circle')).toHaveLength(3);
    expect(skeleton(el)?.textContent?.trim()).toBe('');
  });

  it('marks the growing edge of the turn that is still being written', async () => {
    const el = await mount({
      state: 'streaming',
      entries: [{ ...ENTRIES[2]!, status: 'streaming' }],
    });
    const caret = el.shadowRoot?.querySelector<HTMLElement>(
      '.entry[data-status="streaming"] .content .caret',
    );
    expect(caret).not.toBeNull();
    expect(caret?.hidden).toBe(false);
    expect(el.shadowRoot?.querySelector('.state-notice .state-dots')).not.toBeNull();
  });

  it('hides the caret once the same turn is complete', async () => {
    const el = await mount({ entries: [{ ...ENTRIES[2]!, status: 'streaming' }] });
    expect(el.shadowRoot?.querySelector<HTMLElement>('.caret')?.hidden).toBe(true);
  });

  it('keeps the turns received under offline and marks them stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelectorAll('.entry')).toHaveLength(3);
    expect(el.shadowRoot?.querySelector('.state-notice .state-stale:not([hidden])')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('gives the %s state its own glyph', async (state) => {
    const el = await mount({ entries: [], state });
    expect(el.shadowRoot?.querySelector('[part~="state-glyph"]')).not.toBeNull();
  });

  it('holds the caret still under reduced motion', () => {
    expect(transcriptStyles).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.caret\s*\{[^}]*animation:\s*none/,
    );
  });
});
