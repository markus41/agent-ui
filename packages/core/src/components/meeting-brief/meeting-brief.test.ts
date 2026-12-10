import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './meeting-brief.js';
import { MeetingBriefEntry, SAMPLE_MEETING_BRIEF, type MeetingBrief, type MeetingBriefData } from './meeting-brief.js';

async function mount(props: Partial<MeetingBrief> = {}): Promise<MeetingBrief> {
  const el = document.createElement('aui-meeting-brief') as MeetingBrief;
  Object.assign(el, { brief: structuredClone(SAMPLE_MEETING_BRIEF), ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const root = (el: MeetingBrief) => el.shadowRoot!;

describe('MeetingBrief element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('composes fact-grid, avatars, status pills and source chips', async () => {
    const el = await mount();
    expect(root(el).querySelector('.title')?.textContent).toBe('Northwind renewal review');
    const facts = root(el).querySelector('aui-fact-grid') as HTMLElement & { facts: { id: string; value: string }[] };
    expect(facts.facts.map((fact) => fact.id)).toEqual(['when', 'where', 'who']);
    expect(facts.facts[2]?.value).toBe('1 accepted, 1 tentative, 1 no response');
    expect(root(el).querySelectorAll('aui-avatar')).toHaveLength(3);
    const pills = [...root(el).querySelectorAll('aui-status-pill')].map((pill) => [pill.getAttribute('label'), pill.getAttribute('tone')]);
    expect(pills).toEqual([['Accepted', 'success'], ['Tentative', 'warning'], ['No response', 'neutral']]);
    expect((root(el).querySelector('aui-source-chips') as HTMLElement & { sources: unknown[] }).sources).toHaveLength(2);
    expect(root(el).querySelectorAll('[part="agenda-item"]')).toHaveLength(3);
  });

  it('turns a source chip activation into one item-open request', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    let leaked = 0;
    document.body.addEventListener('aui-meeting-brief-item-open-requested', (event) => seen.push((event as CustomEvent).detail));
    document.body.addEventListener('aui-source-activated', () => { leaked += 1; });
    root(el).querySelector('aui-source-chips')!.dispatchEvent(new CustomEvent('aui-source-activated', { detail: { id: 'r2' }, bubbles: true, composed: true }));
    root(el).querySelector<HTMLButtonElement>('[part="item-button"]')!.click();
    expect(seen).toEqual([{ section: 'related', id: 'r2' }, { section: 'agenda', id: 'a2' }]);
    expect(leaked).toBe(0);
  });

  it('requests a follow-up toggle and keeps the host value until a new brief arrives', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-meeting-brief-follow-up-toggle-requested', (event) => seen.push((event as CustomEvent).detail));
    const box = root(el).querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1]!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(seen).toEqual([{ id: 'f2', done: true }]);
    expect(box.checked).toBe(false);
    const next = structuredClone(SAMPLE_MEETING_BRIEF);
    next.followUps[1]!.done = true;
    el.brief = next;
    await el.updateComplete;
    expect(root(el).querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1]!.checked).toBe(true);
  });

  it('keeps the brief visible but inert while streaming, offline, or disabled', async () => {
    for (const props of [{ state: 'streaming' }, { state: 'offline' }, { disabled: true }] as Partial<MeetingBrief>[]) {
      const el = await mount(props);
      const seen: unknown[] = [];
      el.addEventListener('aui-meeting-brief-item-open-requested', (event) => seen.push(event));
      expect(root(el).querySelector('.title')).not.toBeNull();
      const button = root(el).querySelector<HTMLButtonElement>('[part="item-button"]')!;
      expect(button.disabled).toBe(true);
      button.click();
      expect(seen).toHaveLength(0);
      document.body.innerHTML = '';
    }
  });

  it('renders empty with no brief and error with an inconsistent one', async () => {
    expect(root(await mount({ brief: undefined })).querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    const bad = { ...SAMPLE_MEETING_BRIEF, end: SAMPLE_MEETING_BRIEF.start } as MeetingBriefData;
    expect(root(await mount({ brief: bad })).querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const dup = { ...SAMPLE_MEETING_BRIEF, agenda: [SAMPLE_MEETING_BRIEF.agenda[0]!, SAMPLE_MEETING_BRIEF.agenda[0]!] } as MeetingBriefData;
    expect(root(await mount({ brief: dup })).querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('names both dates when a meeting crosses midnight', async () => {
    const el = await mount({ brief: { ...SAMPLE_MEETING_BRIEF, start: '2026-09-18T06:00:00Z', end: '2026-09-18T08:00:00Z' } });
    const when = (root(el).querySelector('aui-fact-grid') as HTMLElement & { facts: { value: string }[] }).facts[0]!.value;
    expect(when).toMatch(/17/);
    expect(when).toMatch(/18/);
  });

  it('renders host text inertly', async () => {
    const el = await mount({ brief: { ...SAMPLE_MEETING_BRIEF, title: '<img src=x>' } });
    expect(root(el).querySelector('.title')?.textContent).toBe('<img src=x>');
    expect(root(el).querySelector('img')).toBeNull();
  });
});

describe('MeetingBrief catalog entry', () => {
  it('declares states, described props, events and parts', () => {
    for (const state of REQUIRED_STATES) expect(MeetingBriefEntry.states[state]).toBeDefined();
    for (const schema of Object.values(MeetingBriefEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(Object.values(MeetingBriefEntry.events).map((event) => event.browserName)).toEqual([
      'aui-meeting-brief-item-open-requested',
      'aui-meeting-brief-follow-up-toggle-requested',
    ]);
    expect(MeetingBriefEntry.parts).toContain('follow-up');
  });
});
