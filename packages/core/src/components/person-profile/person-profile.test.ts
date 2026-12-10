import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext } from '../../localization.js';
import './person-profile.js';
import { PERSON_PRESENCES, PersonProfileEntry, type PersonProfile } from './person-profile.js';

const BASE: Partial<PersonProfile> = {
  personId: 'p1',
  name: 'Dana Whitfield',
  jobTitle: 'Operations Lead',
  department: 'Client Services',
  email: 'dana@example.com',
  presence: 'busy',
  variant: 'expanded',
  contactActions: [{ action: 'chat', label: 'Message' }, { action: 'email', label: 'Email' }],
  managers: [{ id: 'm1', name: 'Ravi Menon' }, { id: 'm2', name: 'Alex Moreno' }],
  memberships: [{ id: 'g1', name: 'Onboarding' }, { id: 'g2', name: 'Renewals' }, { id: 'g3', name: 'All staff' }, { id: 'g4', name: 'Safety' }],
  maxMemberships: 2,
  recentItems: [{ id: 'i1', title: 'Renewal checklist', source: 'Files' }],
};

async function mount(props: Partial<PersonProfile> = {}): Promise<PersonProfile> {
  const el = document.createElement('aui-person-profile') as PersonProfile;
  Object.assign(el, { ...BASE, state: 'ready', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const q = (el: Element, sel: string) => el.shadowRoot!.querySelector(sel);
const qa = (el: Element, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)];

function listen(names: string[]): Array<[string, unknown]> {
  const seen: Array<[string, unknown]> = [];
  for (const name of names) document.body.addEventListener(name, (e) => seen.push([name, (e as CustomEvent).detail]));
  return seen;
}

describe('PersonProfile element', () => {
  beforeEach(() => { clearLocaleContext(document); document.body.replaceChildren(); });

  it('writes presence in words beside a shaped dot', async () => {
    for (const presence of PERSON_PRESENCES) {
      const el = await mount({ presence });
      expect(q(el, '.presence-dot')?.getAttribute('data-presence')).toBe(presence);
      expect(q(el, '.presence')?.textContent?.trim()).not.toBe('');
    }
    expect(q(await mount({ presence: 'nope' as never }), '.presence')?.textContent).toBe('Presence unknown');
  });

  it('renders the manager chain top-down and opens a manager by id', async () => {
    const el = await mount();
    expect(qa(el, '.manager').map((n) => n.textContent)).toEqual(['Alex Moreno', 'Ravi Menon']);
    const seen = listen(['aui-open-person']);
    (qa(el, '.manager')[1] as HTMLButtonElement).click();
    expect(seen).toEqual([['aui-open-person', { personId: 'm1' }]]);
    expect(q(el, 'nav')?.getAttribute('aria-label')).toBe('Reports to');
  });

  it('collapses memberships into +N and reveals them without emitting', async () => {
    const el = await mount();
    expect(qa(el, '.tag')).toHaveLength(2);
    const overflow = q(el, '.overflow') as HTMLButtonElement;
    expect(overflow.textContent).toBe('+2');
    expect(overflow.getAttribute('aria-expanded')).toBe('false');
    overflow.click();
    await el.updateComplete;
    expect(qa(el, '.tag')).toHaveLength(4);
    expect(overflow.getAttribute('aria-expanded')).toBe('true');
  });

  it('reports contact and open-item intent with opaque ids and renders no links', async () => {
    const el = await mount();
    const seen = listen(['aui-contact', 'aui-open-item']);
    (qa(el, '.contact')[1] as HTMLButtonElement).click();
    (q(el, '.item') as HTMLButtonElement).click();
    expect(seen).toEqual([
      ['aui-contact', { personId: 'p1', action: 'email' }],
      ['aui-open-item', { itemId: 'i1' }],
    ]);
    expect(q(el, '.source')?.textContent).toBe('Files');
    expect(q(el, 'a')).toBeNull();
  });

  it('compact shows identity and contacts only, and its name opens the person', async () => {
    const el = await mount({ variant: 'compact' });
    expect(q(el, '.details')).toBeNull();
    expect(q(el, '.department')).toBeNull();
    const seen = listen(['aui-open-person']);
    (q(el, 'button.name') as HTMLButtonElement).click();
    expect(seen).toEqual([['aui-open-person', { personId: 'p1' }]]);
    expect(qa(el, '.contact')).toHaveLength(2);
  });

  it('keeps details offline but disables every control', async () => {
    const el = await mount({ state: 'offline' });
    expect(q(el, '.name')?.textContent).toBe('Dana Whitfield');
    const controls = qa(el, '.contact, .manager, .item') as HTMLButtonElement[];
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every((b) => b.disabled)).toBe(true);
  });

  it('uses empty with no person and error with half a person', async () => {
    expect(q(await mount({ personId: '', name: '' }), '.state')?.getAttribute('data-kind')).toBe('empty');
    expect(q(await mount({ personId: '' }), '.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('PersonProfile catalog entry', () => {
  it('declares states, described props, and its three events', () => {
    for (const state of REQUIRED_STATES) expect(PersonProfileEntry.states[state]).toBeDefined();
    for (const schema of Object.values(PersonProfileEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(Object.values(PersonProfileEntry.events).map((e) => e.browserName).sort()).toEqual(['aui-contact', 'aui-open-item', 'aui-open-person']);
  });
});
