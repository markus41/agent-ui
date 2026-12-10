import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import './timeline.js';
import { TimelineEntryDefinition, type Timeline, type TimelineEntry } from './timeline.js';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';

afterEach(() => clearLocaleContext(document));

const ENTRIES: TimelineEntry[] = [
  {
    id: 'briefing-ready',
    title: 'Briefing draft is ready to review',
    at: '2 minutes ago',
    actor: 'Research assistant',
    detail: 'Three source conflicts are called out before the recommendation.',
    tone: 'success',
  },
  {
    id: 'source-added',
    title: 'Quarterly board pack was added',
    at: '8 minutes ago',
    actor: 'Northwind workspace',
    tone: 'info',
  },
];

async function mount(props: Partial<Timeline> = {}): Promise<Timeline> {
  const el = document.createElement('aui-timeline') as Timeline;
  Object.assign(el, { label: 'Briefing activity', entries: ENTRIES, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function entries(el: Timeline): HTMLElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLElement>('.entry') ?? [])];
}

describe('Timeline element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a chronological record as an ordered list without changing host order', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('ol.entries')).not.toBeNull();
    expect(entries(el).map((entry) => entry.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      expect.stringContaining('Briefing draft is ready to review'),
      expect.stringContaining('Quarterly board pack was added'),
    ]);
  });

  it('shows what happened, when, and who caused it without relying on the marker colour', async () => {
    const el = await mount();
    const first = entries(el)[0]!;
    expect(first.querySelector('.title')?.textContent).toContain('Briefing draft is ready to review');
    expect(first.querySelector('time')?.textContent).toContain('2 minutes ago');
    expect(first.querySelector('.actor')?.textContent).toContain('Research assistant');
    expect(first.querySelector('.marker')?.textContent).toBe('✓');
    expect(first.getAttribute('data-tone')).toBe('success');
  });

  it('does not announce the initial history as a live update', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');
  });

  it('announces one genuinely new event while streaming, but not a ready-state refresh', async () => {
    const el = await mount({ state: 'streaming' });
    el.entries = [
      { id: 'review-opened', title: 'Review was opened', at: 'now', actor: 'Markus', tone: 'info' },
      ...ENTRIES,
    ];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe(
      'New activity: Review was opened by Markus, now.',
    );

    const ready = await mount();
    ready.entries = [{ id: 'review-opened', title: 'Review was opened', at: 'now' }, ...ENTRIES];
    await ready.updateComplete;
    expect(ready.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');
  });

  it('includes every newly received event when a streaming host delivers a batch', async () => {
    const el = await mount({ state: 'streaming' });
    el.entries = [
      { id: 'review-opened', title: 'Review was opened', at: 'now' },
      { id: 'sources-checked', title: 'Sources were checked', at: 'now' },
      ...ENTRIES,
    ];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe(
      'New activity: Review was opened, now. New activity: Sources were checked, now.',
    );

    el.entries = [
      { id: 'review-completed', title: 'Review was completed', at: 'now' },
      ...el.entries,
    ];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe(
      'New activity: Review was completed, now.',
    );
  });

  it('announces appended oldest-first activity without changing host order', async () => {
    const oldestFirst = [...ENTRIES].reverse();
    const el = await mount({ entries: oldestFirst, order: 'oldest-first', state: 'streaming' });
    el.entries = [
      ...oldestFirst,
      { id: 'review-opened', title: 'Review was opened', at: 'now', actor: 'Markus' },
    ];
    await el.updateComplete;

    expect(entries(el).map((entry) => entry.querySelector('.title')?.textContent)).toEqual([
      'Quarterly board pack was added',
      'Briefing draft is ready to review',
      'Review was opened',
    ]);
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe(
      'New activity: Review was opened by Markus, now.',
    );
  });

  it('prunes evicted announcement identities and never narrates a reorder', async () => {
    const el = await mount({ state: 'streaming' });
    el.entries = [...ENTRIES].reverse();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');

    el.entries = [ENTRIES[0]!];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');

    el.entries = ENTRIES;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe(
      'New activity: Quarterly board pack was added by Northwind workspace, 8 minutes ago.',
    );
  });

  it('bounds retained announcement identities during long-running history replacement', async () => {
    const makeEntries = (prefix: string) =>
      Array.from({ length: 260 }, (_, index): TimelineEntry => ({
        id: `${prefix}-${index}`,
        title: `Activity ${index}`,
        at: 'earlier',
      }));
    const el = await mount({ entries: makeEntries('first') });
    const retainedIds = () =>
      (el as unknown as { readonly seenIds: ReadonlySet<string> }).seenIds;
    expect(retainedIds().size).toBeLessThanOrEqual(200);

    el.entries = makeEntries('replacement');
    await el.updateComplete;
    expect(retainedIds().size).toBeLessThanOrEqual(200);
    expect([...retainedIds()].every((id) => id.startsWith('replacement-'))).toBe(true);
  });

  it('renders a deterministic newest window for either host order without mutating data', async () => {
    const hostEntries = Array.from({ length: 5 }, (_, index): TimelineEntry => ({
      id: `event-${index + 1}`,
      title: `Event ${index + 1}`,
      at: `${index + 1} minutes ago`,
    }));
    const newestFirst = [...hostEntries].reverse();
    const newest = await mount({ entries: newestFirst, order: 'newest-first', windowSize: 2 });
    expect(entries(newest).map((entry) => entry.querySelector('.title')?.textContent)).toEqual([
      'Event 5',
      'Event 4',
    ]);
    expect(newest.entries).toBe(newestFirst);

    const oldestFirst = [...hostEntries];
    const oldest = await mount({ entries: oldestFirst, order: 'oldest-first', windowSize: 2 });
    expect(entries(oldest).map((entry) => entry.querySelector('.title')?.textContent)).toEqual([
      'Event 4',
      'Event 5',
    ]);
    expect(oldest.entries).toBe(oldestFirst);
  });

  it('makes omitted history explicit and associates it with the ordered list', async () => {
    const hostEntries = Array.from({ length: 4 }, (_, index): TimelineEntry => ({
      id: `event-${index}`,
      title: `Event ${index}`,
      at: 'earlier',
    }));
    const newest = await mount({ entries: hostEntries, windowSize: 2 });
    const newestList = newest.shadowRoot?.querySelector('ol.entries');
    const newestOmission = newest.shadowRoot?.querySelector('.omission');
    expect(newestOmission?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '2 earlier activities are outside this view.',
    );
    expect(newestList?.getAttribute('aria-describedby')).toBe('timeline-omission');
    expect(newestList?.nextElementSibling).toBe(newestOmission);

    const oldest = await mount({ entries: hostEntries, order: 'oldest-first', windowSize: 2 });
    const oldestList = oldest.shadowRoot?.querySelector('ol.entries');
    const oldestOmission = oldest.shadowRoot?.querySelector('.omission');
    expect(oldestList?.previousElementSibling).toBe(oldestOmission);
    expect(oldest.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
  });

  it('keeps the omission styling part stable when the full history fits', async () => {
    const el = await mount({ windowSize: 50 });
    const omission = el.shadowRoot?.querySelector<HTMLElement>('[part="omission"]');

    expect(omission).not.toBeNull();
    expect(omission?.hidden).toBe(true);
    expect(el.shadowRoot?.querySelector('ol.entries')?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('retains known activity alongside loading, streaming, or offline notices', async () => {
    const loading = await mount({ state: 'loading' });
    expect(entries(loading)).toHaveLength(2);
    expect(loading.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('loading');

    const streaming = await mount({ state: 'streaming' });
    expect(entries(streaming)).toHaveLength(2);
    expect(streaming.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('streaming');

    const offline = await mount({ state: 'offline' });
    expect(entries(offline)).toHaveLength(2);
    expect(offline.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('gives each retained state its own mark beside the kept entries', async () => {
    const loading = await mount({ state: 'loading' });
    expect(loading.shadowRoot?.querySelector('.state .sk-line')).not.toBeNull();

    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state .state-dots')).not.toBeNull();

    const offline = await mount({ state: 'offline' });
    expect(offline.shadowRoot?.querySelector('.state .state-stale:not([hidden])')).not.toBeNull();
  });

  it('draws three marked entries while loading with nothing to keep', async () => {
    const el = await mount({ entries: [], state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    // Every ready entry leads with a round rail marker, so every loading row
    // leads with a circle rather than a generic line.
    expect(skeleton?.querySelectorAll('.sk-row > .sk-circle').length).toBe(3);
    expect(skeleton?.querySelectorAll('.sk-row > .sk-line').length).toBe(3);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('uses the designed empty state for an empty ready timeline', async () => {
    const el = await mount({ entries: [] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('refuses duplicate or incomplete entries rather than silently merging history', async () => {
    const duplicate = await mount({ entries: [ENTRIES[0]!, ENTRIES[0]!] });
    expect(duplicate.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

    const incomplete = await mount({ entries: [{ id: 'missing-title', title: '', at: 'now' }] });
    expect(incomplete.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('is read-only: timeline entries never smuggle in navigation or approval controls', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
  });

  it('localizes state and streaming announcement copy without changing event values', async () => {
    setLocaleContext(document, {
      messages: ({ id, values, defaultMessage }) => ({
        'timeline.state.streaming.title': 'Lokale Aktivität',
        'timeline.state.streaming.detail': 'Lokales Aktivitätsdetail',
        'timeline.state.empty.title': 'Lokale leere Aktivität',
        'timeline.state.empty.detail': 'Lokales leeres Detail',
        'timeline.state.empty.action': 'Lokale Startaktion',
        'timeline.announcement.newWithActor': `Neu: ${values['title']} / ${values['actor']} / ${values['at']}.`,
      }[id] ?? defaultMessage),
    });

    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.notice-title')?.textContent).toBe('Lokale Aktivität');
    el.entries = [
      { id: 'review-opened', title: 'Host event', at: 'host time', actor: 'Host actor' },
      ...ENTRIES,
    ];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe(
      'Neu: Host event / Host actor / host time.',
    );
    expect(entries(el)[0]?.textContent).toContain('Host event');

    const empty = await mount({ entries: [] });
    expect(empty.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Lokale leere Aktivität');
    expect(empty.shadowRoot?.querySelector('.state-action')?.textContent).toBe('Lokale Startaktion');
  });
});

describe('Timeline catalog entry', () => {
  it('declares every designed state and describes every model-facing prop', () => {
    for (const state of REQUIRED_STATES) {
      expect(TimelineEntryDefinition.states[state]).toBeDefined();
    }
    for (const schema of Object.values(TimelineEntryDefinition.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('keeps a display-only contract and exposes the adaptation parts it renders', () => {
    expect(TimelineEntryDefinition.events).toEqual({});
    expect(TimelineEntryDefinition.acceptsChildren).toBe(false);
    expect([...TimelineEntryDefinition.parts].sort()).toEqual([
      'actor',
      'content',
      'detail',
      'entries',
      'entry',
      'label',
      'marker',
      'omission',
      'root',
      'state',
      'state-action',
      'state-glyph',
      'time',
      'title',
    ]);
  });

  it('gives the visual harness a meaningful multi-event preview', () => {
    const preview = TimelineEntryDefinition.preview!.props.entries as TimelineEntry[];
    expect(preview).toHaveLength(3);
    expect(preview.map((entry) => entry.id)).toEqual(['briefing-ready', 'source-added', 'scope-note']);
  });
});
