import { describe, expect, it } from 'vitest';
import {
  AvailabilityPicker,
  AvailabilityPickerEntry,
  availabilityProposalSchema,
  SAMPLE_AVAILABILITY,
} from './availability-picker.js';

async function mount(proposal = SAMPLE_AVAILABILITY) {
  const element = document.createElement('aui-availability-picker') as AvailabilityPicker;
  element.proposal = structuredClone(proposal);
  element.state = 'ready';
  document.body.append(element);
  await element.updateComplete;
  return element;
}

describe('AvailabilityPicker entry', () => {
  it('declares every designed state', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(AvailabilityPickerEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop and stays controlled', () => {
    for (const [, schema] of Object.entries(AvailabilityPickerEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(Object.keys(AvailabilityPickerEntry.events)).toEqual(['SelectionRequested', 'ChangeRequested']);
    expect(AvailabilityPickerEntry.acceptsChildren).toBe(false);
  });

  it('bounds slots and rejects inconsistent selections', () => {
    expect(availabilityProposalSchema.safeParse(SAMPLE_AVAILABILITY).success).toBe(true);
    expect(availabilityProposalSchema.safeParse({ ...SAMPLE_AVAILABILITY, selectedSlotId: 'missing' }).success).toBe(false);
    expect(availabilityProposalSchema.safeParse({ ...SAMPLE_AVAILABILITY, slots: Array.from({ length: 13 }, (_, index) => ({ ...SAMPLE_AVAILABILITY.slots[0], id: `slot-${index}` })) }).success).toBe(false);
  });

  it('keeps the meeting, time zone, duration and free/busy results visible together', async () => {
    const element = await mount();
    const text = element.shadowRoot?.textContent ?? '';
    expect(text).toContain('Quarterly planning review');
    expect(text).toContain('America/Los_Angeles');
    expect(text).toContain('Duration');
    expect(text).toContain('Free');
    expect(text).toContain('2 conflicts');
    element.remove();
  });

  it('requests a selectable slot without adopting it locally', async () => {
    const element = await mount();
    const details: unknown[] = [];
    element.addEventListener('aui-availability-selection-requested', event => details.push((event as CustomEvent).detail));
    const free = element.shadowRoot?.querySelector<HTMLButtonElement>('.slot.free');
    free?.click();
    await element.updateComplete;
    expect(details).toEqual([{ slotId: 'tue-0900', start: '2026-09-15T16:00:00Z', end: '2026-09-15T16:30:00Z' }]);
    expect(free?.getAttribute('aria-pressed')).toBe('false');
    element.remove();
  });

  it('prevents busy and conflicting proposals from being chosen', async () => {
    const element = await mount();
    const details: unknown[] = [];
    element.addEventListener('aui-availability-selection-requested', event => details.push((event as CustomEvent).detail));
    const conflict = element.shadowRoot?.querySelector<HTMLButtonElement>('.slot.conflict');
    expect(conflict?.disabled).toBe(true);
    conflict?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(details).toEqual([]);
    element.remove();
  });

  it('requests a duration recalculation without rewriting the proposal', async () => {
    const element = await mount();
    const details: unknown[] = [];
    element.addEventListener('aui-availability-change-requested', event => details.push((event as CustomEvent).detail));
    element.shadowRoot?.querySelector('aui-select')?.dispatchEvent(new CustomEvent('aui-select-changed', {
      detail: { value: '45' }, bubbles: true, composed: true,
    }));
    expect(details).toEqual([{ durationMinutes: 45 }]);
    expect(element.proposal?.durationMinutes).toBe(30);
    element.remove();
  });
});
