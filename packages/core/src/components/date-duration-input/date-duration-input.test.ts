import { describe, expect, it } from 'vitest';
import { DateDurationInput, DateDurationInputEntry, resolveDateDuration, type DateDurationValue } from './date-duration-input.js';

const pacific = (startLocal: string, durationMinutes = 30): DateDurationValue => ({
  startLocal, durationMinutes, timeZone: 'America/Los_Angeles',
});

describe('date and duration', () => {
  it('adds elapsed minutes across midnight in the named zone', () => {
    expect(resolveDateDuration(pacific('2026-12-09T23:45'))).toEqual({
      kind: 'ready', start: '2026-12-10T07:45:00.000Z', end: '2026-12-10T08:15:00.000Z',
    });
  });

  it('refuses a skipped clock time and keeps elapsed time across a clock change', () => {
    expect(resolveDateDuration(pacific('2026-03-08T02:15'))).toEqual({ kind: 'gap' });
    expect(resolveDateDuration(pacific('2026-03-08T01:45'))).toEqual({
      kind: 'ready', start: '2026-03-08T09:45:00.000Z', end: '2026-03-08T10:15:00.000Z',
    });
  });

  it('keeps both occurrences of a repeated time until the host echoes a choice', () => {
    const base = pacific('2026-11-01T01:30');
    const fold = resolveDateDuration(base);
    expect(fold).toEqual({ kind: 'fold', occurrences: {
      earlier: '2026-11-01T08:30:00.000Z', later: '2026-11-01T09:30:00.000Z',
    } });
    expect(resolveDateDuration({ ...base, occurrence: 'earlier' })).toMatchObject({
      kind: 'ready', start: '2026-11-01T08:30:00.000Z', end: '2026-11-01T09:00:00.000Z',
    });
    expect(resolveDateDuration({ ...base, occurrence: 'later' })).toMatchObject({
      kind: 'ready', start: '2026-11-01T09:30:00.000Z', end: '2026-11-01T10:00:00.000Z',
    });
  });

  it('does not assume every clock change is one hour', () => {
    const value: DateDurationValue = {
      timeZone: 'Australia/Lord_Howe', startLocal: '2026-04-05T01:45', durationMinutes: 30,
    };
    expect(resolveDateDuration(value)).toEqual({
      kind: 'fold', occurrences: {
        earlier: '2026-04-04T14:45:00.000Z', later: '2026-04-04T15:15:00.000Z',
      },
    });
  });

  it('treats intermediate blank input and invalid dates differently', () => {
    expect(resolveDateDuration(pacific(''))).toEqual({ kind: 'missing' });
    expect(DateDurationInputEntry.props.safeParse({ label: 'Shift', state: 'ready', value: pacific('2026-02-31T13:00') }).success).toBe(false);
    expect(DateDurationInputEntry.props.safeParse({ label: 'Shift', state: 'ready', value: pacific('2028-02-29T13:00') }).success).toBe(true);
  });

  it('emits an exact occurrence request and preserves focus while the host accepts it', async () => {
    const element = new DateDurationInput();
    element.label = 'Handoff time';
    element.value = pacific('2026-11-01T01:30');
    document.body.append(element);
    const events: unknown[] = [];
    element.addEventListener('aui-date-duration-change-requested', event => {
      if (event instanceof CustomEvent) events.push(event.detail);
    });
    try {
      await element.updateComplete;
      const later = element.shadowRoot?.querySelector<HTMLButtonElement>('[part="occurrences"] button:nth-child(2)');
      if (!later) throw new Error('No repeated time choices');
      later.focus();
      later.click();
      expect(element.value?.occurrence).toBeUndefined();
      expect(events).toEqual([{ value: { ...element.value, occurrence: 'later' } }]);
      element.value = { ...pacific('2026-11-01T01:30'), occurrence: 'later' };
      await element.updateComplete;
      expect(element.shadowRoot?.activeElement).toBe(later);
      expect(later.getAttribute('aria-pressed')).toBe('true');
      expect(element.shadowRoot?.querySelector('time')?.dateTime).toBe('2026-11-01T09:30:00.000Z');
    } finally {
      element.remove();
    }
  });
});
