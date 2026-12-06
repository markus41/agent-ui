import { describe, expect, it } from 'vitest';
import {
  MeetingList,
  MeetingListEntry,
  meetingListProposalSchema,
  SAMPLE_MEETING_LIST,
} from './meeting-list.js';

async function mount(proposal = SAMPLE_MEETING_LIST) {
  const element = document.createElement('aui-meeting-list') as MeetingList;
  element.label = proposal.label;
  element.range = structuredClone(proposal.range);
  element.meetings = structuredClone(proposal.meetings);
  element.state = 'ready';
  document.body.append(element);
  await element.updateComplete;
  return element;
}

describe('MeetingList entry', () => {
  it('declares every designed state', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(MeetingListEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop, forwards it, and never accepts children', () => {
    for (const [, schema] of Object.entries(MeetingListEntry.props.shape)) expect(schema.description).toBeTruthy();
    const forwarded = new Set(MeetingListEntry.elementProperties.map((property) => property.name));
    for (const name of Object.keys(MeetingListEntry.props.shape)) expect(forwarded.has(name)).toBe(true);
    expect(MeetingListEntry.acceptsChildren).toBe(false);
    expect(MeetingListEntry.personalization).toBeNull();
  });

  it('declares distinct cancel and decline events, never one collapsed verb', () => {
    expect(Object.keys(MeetingListEntry.events).sort()).toEqual(['CancelRequested', 'DeclineRequested']);
    expect(MeetingListEntry.events.CancelRequested.browserName).toBe('aui-meeting-list-cancel-requested');
    expect(MeetingListEntry.events.DeclineRequested.browserName).toBe('aui-meeting-list-decline-requested');
  });

  it('accepts the sample proposal and rejects duplicate keys', () => {
    expect(meetingListProposalSchema.safeParse(SAMPLE_MEETING_LIST).success).toBe(true);
    const duplicated = {
      ...SAMPLE_MEETING_LIST,
      meetings: [SAMPLE_MEETING_LIST.meetings[0], { ...SAMPLE_MEETING_LIST.meetings[0] }],
    };
    expect(meetingListProposalSchema.safeParse(duplicated).success).toBe(false);
  });

  it('rejects a meeting whose end is not after its start', () => {
    const first = SAMPLE_MEETING_LIST.meetings[0]!;
    const invalid = {
      ...SAMPLE_MEETING_LIST,
      meetings: [{ ...first, end: first.start }],
    };
    expect(meetingListProposalSchema.safeParse(invalid).success).toBe(false);
  });

  it('offers Cancel meeting for an organised meeting and Decline for an invited one', async () => {
    const element = await mount();
    const rows = element.shadowRoot?.querySelectorAll<HTMLElement>('[part="meeting"]');
    expect(rows?.length).toBe(SAMPLE_MEETING_LIST.meetings.length);

    const organized = element.shadowRoot?.querySelector('[data-role="organizer"] aui-button');
    const invited = element.shadowRoot?.querySelector('[data-role="attendee"] aui-button');
    expect(organized?.getAttribute('label')).toBe('Cancel meeting');
    expect(invited?.getAttribute('label')).toBe('Decline');

    const text = element.shadowRoot?.textContent ?? '';
    expect(text).toContain('You organise this meeting');
    expect(text).toContain('Priya Raman organises this meeting');
    element.remove();
  });

  it('requests cancellation by opaque key for an organised meeting, never a row index', async () => {
    const element = await mount();
    const details: unknown[] = [];
    element.addEventListener('aui-meeting-list-cancel-requested', (event) =>
      details.push((event as CustomEvent).detail));
    // The first organised, still-actionable meeting in the sample set — 'evt-3' is also
    // organised but already carries an outcome and offers no button.
    const row = [...(element.shadowRoot?.querySelectorAll<HTMLElement>('[part="meeting"]') ?? [])]
      .find((candidate) => candidate.getAttribute('data-role') === 'organizer' && candidate.querySelector('aui-button'));
    row?.querySelector<HTMLElement>('aui-button')?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await element.updateComplete;
    expect(details).toEqual([{ key: 'evt-1' }]);
    element.remove();
  });

  it('requests decline by opaque key for an invited meeting', async () => {
    const element = await mount();
    const details: unknown[] = [];
    element.addEventListener('aui-meeting-list-decline-requested', (event) =>
      details.push((event as CustomEvent).detail));
    const row = [...(element.shadowRoot?.querySelectorAll<HTMLElement>('[part="meeting"]') ?? [])]
      .find((candidate) => candidate.getAttribute('data-role') === 'attendee');
    row?.querySelector<HTMLElement>('aui-button')?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await element.updateComplete;
    expect(details).toEqual([{ key: 'evt-2' }]);
    element.remove();
  });

  it('replaces the button with the past-tense outcome once the host reports one, keeping the verb distinct', async () => {
    const element = await mount();
    const cancelledRow = [...(element.shadowRoot?.querySelectorAll<HTMLElement>('[part="meeting"]') ?? [])]
      .find((candidate) => candidate.textContent?.includes('Weekly delivery standup'));
    expect(cancelledRow?.querySelector('[part="outcome"]')?.textContent).toBe('Cancelled');
    expect(cancelledRow?.querySelector('aui-button')).toBeNull();
    element.remove();
  });

  it('names the searched range in the ready summary', async () => {
    const element = await mount();
    const text = element.shadowRoot?.textContent ?? '';
    expect(text).toMatch(/3 meetings between/);
    element.remove();
  });

  it('names the searched range in the empty state rather than saying nothing was found', async () => {
    const element = await mount({ ...SAMPLE_MEETING_LIST, meetings: [] });
    expect(element.shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('empty');
    const text = element.shadowRoot?.textContent ?? '';
    expect(text).toContain('No meetings were found between');
    element.remove();
  });

  it('names the range’s last INCLUDED day, not the exclusive end’s midnight boundary', async () => {
    // "Cancel everything tomorrow": a whole-day range is [00:00, next 00:00) —
    // the exclusive end falls exactly on the day AFTER the one searched.
    const element = await mount({
      ...SAMPLE_MEETING_LIST,
      range: { start: '2026-09-16T00:00:00Z', end: '2026-09-17T00:00:00Z' },
      meetings: [],
    });
    const text = element.shadowRoot?.textContent ?? '';
    expect(text).toContain('Wed, Sep 16 and Wed, Sep 16');
    expect(text).not.toContain('Thu');
    element.remove();
  });

  it('keeps meetings visible while offline, with actions disabled by the state', async () => {
    const element = await mount();
    element.state = 'offline';
    await element.updateComplete;
    const text = element.shadowRoot?.textContent ?? '';
    expect(text).toContain('Quarterly planning review');
    const button = element.shadowRoot?.querySelector<HTMLElement>('aui-button');
    expect(button?.hasAttribute('disabled')).toBe(true);
    element.remove();
  });

  it('treats an invalid proposal as an error rather than a blank frame', async () => {
    const element = document.createElement('aui-meeting-list') as MeetingList;
    element.label = 'Meetings';
    element.range = SAMPLE_MEETING_LIST.range;
    element.meetings = [{ ...SAMPLE_MEETING_LIST.meetings[0], subject: '' }] as unknown as MeetingList['meetings'];
    element.state = 'ready';
    document.body.append(element);
    await element.updateComplete;
    expect(element.shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('error');
    element.remove();
  });

  it('renders loading, not error, before a range and meetings have arrived', async () => {
    const element = document.createElement('aui-meeting-list') as MeetingList;
    element.label = 'Meetings';
    element.state = 'loading';
    document.body.append(element);
    await element.updateComplete;
    expect(element.shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('loading');
    element.remove();
  });
});
