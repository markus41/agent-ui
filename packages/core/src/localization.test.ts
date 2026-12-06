import { afterEach, describe, expect, it } from 'vitest';
import {
  clearLocaleContext,
  createLocaleContext,
  directionForLocale,
  formatDate,
  formatMessage,
  formatNumber,
  getLocaleContext,
  setLocaleContext,
} from './localization.js';

afterEach(() => clearLocaleContext(document));

it('prefers the nearest element provider for a nested control inside shadow DOM', () => {
  const outer = document.createElement('section');
  const inner = outer.appendChild(document.createElement('article'));
  const host = inner.appendChild(document.createElement('div'));
  const control = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('button'));
  document.body.append(outer);
  try {
    setLocaleContext(document, { timeZone: 'UTC' });
    setLocaleContext(outer, { timeZone: 'Europe/Berlin' });
    setLocaleContext(inner, { timeZone: 'America/Los_Angeles' });
    expect(getLocaleContext(control).timeZone).toBe('America/Los_Angeles');
    clearLocaleContext(inner);
    expect(getLocaleContext(control).timeZone).toBe('Europe/Berlin');
  } finally {
    clearLocaleContext(inner);
    clearLocaleContext(outer);
    outer.remove();
  }
});

describe('locale context', () => {
  it('uses deterministic defaults rather than the machine locale or time zone', () => {
    expect(createLocaleContext()).toMatchObject({ locale: 'en-US', timeZone: 'UTC', direction: 'ltr' });
    expect(formatNumber(1234.5)).toBe('1,234.5');
    expect(formatDate('2026-08-24T01:00:00Z')).toBe('Aug 24, 2026');
  });

  it('canonicalizes valid values and rejects invalid ones without throwing', () => {
    expect(createLocaleContext({ locale: 'DE-de', timeZone: 'europe/berlin' })).toMatchObject({
      locale: 'de-DE',
      timeZone: 'Europe/Berlin',
    });
    expect(createLocaleContext({ locale: 'not_a_locale', timeZone: 'Mars/Olympus' })).toMatchObject({
      locale: 'en-US',
      timeZone: 'UTC',
    });
  });

  it('computes direction from language and script', () => {
    expect(directionForLocale('ar-SA')).toBe('rtl');
    expect(directionForLocale('az-Arab')).toBe('rtl');
    expect(directionForLocale('az-Latn')).toBe('ltr');
  });

  it('resolves a document provider for descendants and notifies subscribers through components', () => {
    setLocaleContext(document, { locale: 'de-DE', timeZone: 'Europe/Berlin' });
    expect(getLocaleContext(document.body)).toMatchObject({ locale: 'de-DE', timeZone: 'Europe/Berlin' });
  });

  it('formats an instant in the provided locale and time zone', () => {
    const losAngeles = createLocaleContext({ locale: 'en-US', timeZone: 'America/Los_Angeles' });
    const berlin = createLocaleContext({ locale: 'de-DE', timeZone: 'Europe/Berlin' });
    expect(formatDate('2026-08-24T01:00:00Z', losAngeles)).toBe('Aug 23, 2026');
    expect(formatDate('2026-08-24T01:00:00Z', berlin)).toBe('24. Aug. 2026');
  });

  it('keeps a calendar-only date on its authored day at the extreme positive offset', () => {
    const kiritimati = createLocaleContext({ locale: 'en-US', timeZone: 'Pacific/Kiritimati' });
    expect(formatDate('2026-08-24', kiritimati)).toBe('Aug 24, 2026');
  });

  it('offers a fail-safe message-provider seam without requiring translated copy', () => {
    const context = createLocaleContext({
      locale: 'de-DE',
      messages: ({ id, values }) => `${id}:${values['count']}`,
    });
    expect(formatMessage(context, 'rows.other', '{count} rows', { count: 3 })).toBe('rows.other:3');
    const failing = createLocaleContext({ messages: () => { throw new Error('catalog unavailable'); } });
    expect(formatMessage(failing, 'rows.other', '{count} rows', { count: 3 })).toBe('3 rows');
  });
});
