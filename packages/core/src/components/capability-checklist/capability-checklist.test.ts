import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUIRED_STATES, disableDevWarnings, enableDevWarnings } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './capability-checklist.js';
import {
  CAPABILITY_STATUSES,
  CapabilityChecklistEntry,
  type CapabilityChecklist,
  type CapabilityItem,
} from './capability-checklist.js';

const ITEMS: CapabilityItem[] = [
  { id: 'mail', name: 'Read your mail', status: 'ready', group: 'Account' },
  { id: 'files', name: 'Open your files', status: 'needs-your-consent', reason: 'No permission yet.', remedy: { action: 'grant', label: 'Give permission' }, group: 'Account' },
  { id: 'people', name: 'Look up people', status: 'needs-admin', remedy: { action: 'ask-admin', label: 'Ask your admin' }, group: 'Organization' },
  { id: 'notes', name: 'Read meeting notes', status: 'checking', group: 'Organization' },
];

async function mount(props: Partial<CapabilityChecklist> = {}): Promise<CapabilityChecklist> {
  const el = document.createElement('aui-capability-checklist') as CapabilityChecklist;
  Object.assign(el, { label: 'What the assistant can reach', items: ITEMS, state: 'ready', ...props });
  document.body.append(el);
  await el.updateComplete;
  await Promise.resolve();
  return el;
}

const q = (el: Element, sel: string) => el.shadowRoot!.querySelector(sel);
const qa = (el: Element, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)];

describe('CapabilityChecklist element', () => {
  beforeEach(() => { clearLocaleContext(document); document.body.innerHTML = ''; });

  it('summarises progress, groups items in first-seen order, and marks each status in words', async () => {
    const el = await mount();
    expect(q(el, '.summary')?.textContent).toBe('1 of 4 ready');
    expect(qa(el, '.group-label').map((n) => n.textContent)).toEqual(['Account', 'Organization']);
    expect(qa(el, '.item').map((n) => n.getAttribute('data-status'))).toEqual(['ready', 'needs-your-consent', 'needs-admin', 'checking']);
    expect(qa(el, '.status').map((n) => n.textContent)).toEqual(['Ready', 'Needs your permission', 'Needs an administrator', 'Checking']);
    expect(q(el, '.item[data-status="checking"]')?.getAttribute('aria-busy')).toBe('true');
  });

  it('reports the capability id and opaque action when a remedy is chosen', async () => {
    const el = await mount();
    const details: unknown[] = [];
    document.body.addEventListener('aui-remedy', (e) => details.push((e as CustomEvent).detail));
    (qa(el, '.remedy') as HTMLButtonElement[])[1]!.click();
    expect(details).toEqual([{ capabilityId: 'people', action: 'ask-admin' }]);
    expect(q(el, 'a')).toBeNull();
  });

  it('names a fix for every non-ready status even without a host remedy', async () => {
    const items = CAPABILITY_STATUSES.filter((s) => s !== 'ready').map((status) => ({ id: status, name: status, status }));
    const el = await mount({ items });
    const fallbacks = qa(el, '.fallback').map((n) => n.textContent ?? '');
    expect(fallbacks).toHaveLength(items.length);
    for (const text of fallbacks) {
      expect(text.trim().length).toBeGreaterThan(10);
      expect(text.toLowerCase()).not.toMatch(/^not yet/);
    }
    expect(qa(el, '.remedy')).toHaveLength(0);
  });

  it('counts every capability in the summary while capping the rows', async () => {
    const items = Array.from({ length: 205 }, (_, i) => ({ id: `c${i}`, name: `C${i}`, status: 'ready' as const }));
    const el = await mount({ items });
    expect(q(el, '.summary')?.textContent).toBe('205 of 205 ready');
    expect(qa(el, '.item')).toHaveLength(200);
    expect(q(el, '.omission')?.textContent).toBe('5 more capabilities are not listed here.');
  });

  it('never promotes an unknown status to ready', async () => {
    const el = await mount({ items: [{ id: 'x', name: 'Mystery', status: 'fine' as never }] });
    expect(q(el, '.item')?.getAttribute('data-status')).toBe('blocked');
    expect(q(el, '.summary')?.textContent).toBe('0 of 1 ready');
  });

  it('disables remedies while streaming and offline, keeping the items readable', async () => {
    for (const state of ['streaming', 'offline'] as const) {
      const el = await mount({ state });
      const buttons = qa(el, '.remedy') as HTMLButtonElement[];
      expect(buttons.length).toBeGreaterThan(0);
      expect(buttons.every((b) => b.disabled)).toBe(true);
      expect(q(el, '.name')?.textContent).toBe('Read your mail');
    }
  });

  it('uses empty for no items and error for duplicate or nameless items', async () => {
    expect(q(await mount({ items: [] }), '.state')?.getAttribute('data-kind')).toBe('empty');
    expect(q(await mount({ items: [ITEMS[0]!, ITEMS[0]!] }), '.state')?.getAttribute('data-kind')).toBe('error');
    expect(q(await mount({ items: [{ id: 'a', name: ' ', status: 'ready' }] }), '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('localizes the summary, statuses, and fallback copy', async () => {
    setLocaleContext(document, {
      locale: 'de-DE',
      messages: ({ id, defaultMessage, values }) => ({
        'capabilityChecklist.summary': `${String(values.ready)} von ${String(values.total)} bereit`,
        'capabilityChecklist.status.blocked': 'Gesperrt',
        'capabilityChecklist.fallback.blocked': 'Fragen Sie Ihren Administrator.',
      })[id] ?? defaultMessage,
    });
    const el = await mount({ items: [{ id: 'b', name: 'Sites', status: 'blocked' }] });
    expect(q(el, '.summary')?.textContent).toBe('0 von 1 bereit');
    expect(q(el, '.status')?.textContent).toBe('Gesperrt');
    expect(q(el, '.fallback')?.textContent).toBe('Fragen Sie Ihren Administrator.');
  });
});

describe('CapabilityChecklist development warning', () => {
  afterEach(() => { disableDevWarnings(); vi.restoreAllMocks(); document.body.innerHTML = ''; });

  it('warns when a non-ready item has no remedy, and stays silent when every gap has one', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    enableDevWarnings();
    await mount();
    expect(warn).not.toHaveBeenCalled();
    const el = await mount({ items: [{ id: 'sites', name: 'Search sites', status: 'blocked' }] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(warn.mock.calls.map((c) => String(c[0])).some((m) => m.includes('missing-remedy') && m.includes('sites'))).toBe(true);
    expect(q(el, '.fallback')).not.toBeNull();
  });
});

describe('CapabilityChecklist catalog entry', () => {
  it('declares states, described props, the remedy event, and a preview covering every status', () => {
    for (const state of REQUIRED_STATES) expect(CapabilityChecklistEntry.states[state]).toBeDefined();
    for (const schema of Object.values(CapabilityChecklistEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(CapabilityChecklistEntry.events.Remedy?.browserName).toBe('aui-remedy');
    const statuses = new Set((CapabilityChecklistEntry.preview!.props!.items as CapabilityItem[]).map((i) => i.status));
    expect([...statuses].sort()).toEqual([...CAPABILITY_STATUSES].sort());
  });
});
