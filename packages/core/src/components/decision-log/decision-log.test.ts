import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './decision-log.js';
import { DecisionLogEntry, SAMPLE_DECISIONS, type DecisionLog } from './decision-log.js';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';

async function mount(props: Partial<DecisionLog> = {}): Promise<DecisionLog> {
  const el = document.createElement('aui-decision-log') as DecisionLog;
  Object.assign(el, { label: 'Renewal decisions', decisions: SAMPLE_DECISIONS, timeZone: 'America/Los_Angeles', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const $$ = (el: DecisionLog, selector: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(selector)];

describe('DecisionLog element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('groups by day in time order, whatever order the host sent', async () => {
    const el = await mount({ decisions: [...SAMPLE_DECISIONS].reverse() });
    expect($$(el, '[part="group-heading"]').map((h) => h.textContent)).toHaveLength(2);
    expect($$(el, '[part="text"]').map((t) => t.textContent)).toEqual([
      'Offer a two-year renewal at the current rate',
      'Send the usage breakdown by team',
      'Offer a one-year renewal with a 5% uplift',
    ]);
  });

  it('formats days and times in the provided locale and the host time zone', async () => {
    setLocaleContext(document, { locale: 'de-DE', timeZone: 'Europe/Berlin' });
    try {
      const el = await mount({ timeZone: '' });
      const first = SAMPLE_DECISIONS.reduce((a, b) => (Date.parse(a.at) <= Date.parse(b.at) ? a : b));
      const heading = $$(el, '[part="group-heading"]')[0]!.textContent;
      expect(heading).toBe(new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(first.at)));
    } finally {
      clearLocaleContext(document);
    }
  });

  it('lets a host arrive without a label, but never renders malformed decisions', async () => {
    const loading = await mount({ label: '', state: 'loading' });
    expect(loading.shadowRoot!.querySelector('[part~="state"]')?.getAttribute('data-kind')).toBe('loading');
    const broken = await mount({ label: '', state: 'loading', decisions: [{ id: 'x' }] as never });
    expect(broken.shadowRoot!.querySelector('[part~="state"]')?.getAttribute('data-kind')).toBe('error');
  });

  it('groups by meeting and can put the newest first', async () => {
    const el = await mount({ groupBy: 'meeting', newestFirst: true });
    expect($$(el, '[part="group"]').map((g) => g.getAttribute('data-group'))).toEqual(['m2', 'm1']);
    expect($$(el, '[part="group-heading"]')[0]?.textContent).toMatch(/^Pricing review · /);
  });

  it('says status in words, names the replacement, and marks superseded text', async () => {
    const el = await mount();
    const pills = $$(el, 'aui-status-pill').map((pill) => [pill.getAttribute('label'), pill.getAttribute('tone')]);
    expect(pills).toEqual([['Superseded', 'neutral'], ['Agreed', 'success'], ['Proposed', 'info']]);
    expect($$(el, '[part="replaced-by"]')[0]?.textContent).toBe('Replaced by: Offer a one-year renewal with a 5% uplift');
    expect($$(el, '[part="decision"]')[0]?.getAttribute('data-status')).toBe('superseded');
    expect($$(el, '[part="meta"]')[2]?.textContent).toMatch(/^Avery Chen and Sam Rivera · /);
  });

  it('requests a source open and nothing else', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-decision-log-source-open-requested', (event) => seen.push((event as CustomEvent).detail));
    $$(el, '[part="source"]')[1]!.click();
    expect(seen).toEqual([{ decisionId: 'd3', sourceId: 'turn-212' }]);
    expect(el.shadowRoot!.querySelector('a')).toBeNull();
  });

  it('keeps decisions visible but sources inert while offline', async () => {
    const el = await mount({ state: 'offline' });
    const seen: unknown[] = [];
    el.addEventListener('aui-decision-log-source-open-requested', (event) => seen.push(event));
    expect($$(el, '[part="decision"]')).toHaveLength(3);
    $$(el, '[part="source"]')[0]!.click();
    expect(seen).toHaveLength(0);
  });

  it('groups and deduplicates on trimmed ids, and emits trimmed ids', async () => {
    const padded = SAMPLE_DECISIONS.map((decision, index) => ({ ...decision, meetingId: index < 2 ? ' m1 ' : 'm2', source: decision.source && { ...decision.source, id: ` ${decision.source.id} ` } }));
    const el = await mount({ decisions: padded, groupBy: 'meeting' });
    expect($$(el, '[part="group"]').map((g) => g.getAttribute('data-group'))).toEqual(['m1', 'm2']);
    const seen: unknown[] = [];
    el.addEventListener('aui-decision-log-source-open-requested', (event) => seen.push((event as CustomEvent).detail));
    $$(el, '[part="source"]')[0]!.click();
    expect(seen).toEqual([{ decisionId: 'd1', sourceId: 'turn-88' }]);
    const dup = [SAMPLE_DECISIONS[0]!, { ...SAMPLE_DECISIONS[1]!, id: ' d1 ' }];
    expect((await mount({ decisions: dup })).shadowRoot!.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('reports empty, duplicate ids, and meeting grouping without meeting ids honestly', async () => {
    expect((await mount({ decisions: [] })).shadowRoot!.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    expect((await mount({ decisions: [SAMPLE_DECISIONS[0]!, SAMPLE_DECISIONS[0]!] })).shadowRoot!.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const noMeeting = SAMPLE_DECISIONS.map(({ meetingId: _, ...rest }) => rest);
    expect((await mount({ decisions: noMeeting, groupBy: 'meeting' })).shadowRoot!.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('DecisionLog catalog entry', () => {
  it('declares states, described props and its event', () => {
    for (const state of REQUIRED_STATES) expect(DecisionLogEntry.states[state]).toBeDefined();
    for (const schema of Object.values(DecisionLogEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(DecisionLogEntry.events.SourceOpenRequested.browserName).toBe('aui-decision-log-source-open-requested');
  });
});
