import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './send-card.js';
import { SendCardEntry, type SendCard } from './send-card.js';
import type { SendCardRecipient } from './send-model.js';

const TO: SendCardRecipient[] = [{ address: 'avery@example.com', displayName: 'Avery Morgan', status: 'inside' }];
const CC: SendCardRecipient[] = [{ address: 'ops@partner.example.com', displayName: 'Partner Ops', status: 'outside' }];
const BCC: SendCardRecipient[] = [{ address: 'records@example.com', displayName: 'Records', status: 'unchecked' }];

async function mount(props: Partial<SendCard> = {}): Promise<SendCard> {
  const el = document.createElement('aui-send-card') as SendCard;
  Object.assign(el, {
    channel: 'mail',
    phase: 'editing',
    heading: 'New message',
    subject: 'Quarterly business review',
    to: TO,
    body: 'Hello team, the review is ready.',
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('SendCard element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders the resolved To group', async () => {
    const el = await mount();
    const chips = el.shadowRoot?.querySelectorAll('[data-testid="send-card-recipient"][data-group="to"]');
    expect(chips).toHaveLength(1);
    expect(chips?.[0]?.textContent).toContain('Avery Morgan');
  });

  describe('Bcc never leaks into a visible recipient group', () => {
    it('keeps To, Cc and Bcc in three separate DOM groups', async () => {
      const el = await mount({ cc: CC, bcc: BCC });
      const toGroup = el.shadowRoot?.querySelector('.recipients[data-group="to"]');
      const ccGroup = el.shadowRoot?.querySelector('.recipients[data-group="cc"]');
      const bccGroup = el.shadowRoot?.querySelector('.recipients[data-group="bcc"]');
      expect(toGroup).not.toBeNull();
      expect(ccGroup).not.toBeNull();
      expect(bccGroup).not.toBeNull();

      // Bcc's own container is a distinct element, never nested inside — nor
      // a sibling markup pass sharing a class with — the To/Cc container.
      const bccContainer = el.shadowRoot?.querySelector('.recipients-bcc');
      expect(bccContainer?.contains(toGroup!)).toBe(false);
      expect(bccContainer?.contains(ccGroup!)).toBe(false);
      expect(bccContainer?.contains(bccGroup!)).toBe(true);

      expect(toGroup?.textContent).not.toContain('Records');
      expect(ccGroup?.textContent).not.toContain('Records');
      expect(bccGroup?.textContent).toContain('Records');
    });

    it('never appears in the To or Cc group even when an address is reused across groups', async () => {
      const sharedAddress = 'shared@example.com';
      const el = await mount({
        to: [{ address: sharedAddress, displayName: 'Shared Person', status: 'inside' }],
        cc: CC,
        bcc: [{ address: sharedAddress, displayName: 'Shared Person', status: 'inside' }],
      });
      const visibleGroups = [
        el.shadowRoot?.querySelector('.recipients[data-group="to"]'),
        el.shadowRoot?.querySelector('.recipients[data-group="cc"]'),
      ];
      const bccGroup = el.shadowRoot?.querySelector('.recipients[data-group="bcc"]');
      // The address legitimately appears once in To (its own group) — the
      // property under test is that BCC'S OWN COPY never renders inside the
      // combined visible groups, i.e. there is exactly one chip carrying it
      // across "to"/"cc", not two (which would mean bcc's entry leaked in).
      const visibleChipsWithAddress = visibleGroups.flatMap((group) =>
        [...(group?.querySelectorAll('[data-testid="send-card-recipient"]') ?? [])].filter((chip) =>
          chip.textContent?.includes('Shared Person')),
      );
      expect(visibleChipsWithAddress).toHaveLength(1);
      expect(bccGroup?.textContent).toContain('Shared Person');
    });

    it('the catalog model keeps to, cc and bcc as three independent arrays, never one combined list', () => {
      // Static proof alongside the DOM proof above: nothing in the schema
      // gives a caller a single merged "recipients" shape to accidentally
      // pass bcc entries through.
      expect(Object.keys(SendCardEntry.props.shape)).toEqual(
        expect.arrayContaining(['to', 'cc', 'bcc']),
      );
      expect(Object.keys(SendCardEntry.props.shape)).not.toContain('recipients');
    });
  });

  describe('an immutable reply target resists a draft edit', () => {
    it('renders To and Cc as read-only, even while phase is editing', async () => {
      const el = await mount({
        phase: 'editing',
        cc: CC,
        replyOrigin: { label: 'Replying to Avery Morgan' },
      });
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-recipient-input"][data-group="to"]')).toBeNull();
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-recipient-remove"][data-group="to"]')).toBeNull();
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-recipient-input"][data-group="cc"]')).toBeNull();
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-recipient-remove"][data-group="cc"]')).toBeNull();
    });

    it('leaves Bcc editable, since it is the sender\'s own addition and not part of the fixed thread', async () => {
      const el = await mount({ phase: 'editing', replyOrigin: { label: 'Replying to Avery Morgan' } });
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-recipient-input"][data-group="bcc"]')).not.toBeNull();
    });

    it('locks the subject and shows the reply as a read-only heading, even while phase is editing', async () => {
      const el = await mount({ phase: 'editing', replyOrigin: { label: 'Replying to Avery Morgan' } });
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-subject"]')).toBeNull();
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-heading"]')?.textContent).toContain('Quarterly business review');
    });

    it('refuses a direct recipient-change request against a locked group and dispatches nothing', async () => {
      const el = await mount({ phase: 'editing', replyOrigin: { label: 'Replying to Avery Morgan' } });
      const seen: CustomEvent[] = [];
      el.addEventListener('aui-send-card-recipient-remove-requested', (event) => seen.push(event as CustomEvent));
      el.addEventListener('aui-send-card-recipient-add-requested', (event) => seen.push(event as CustomEvent));
      // Exercised directly, past the missing UI affordance already proven
      // above: even a caller that reaches around the rendered DOM cannot
      // move the reply's fixed recipients through this element's own API.
      (el as unknown as { requestRemove(group: string, address: string): void }).requestRemove('to', TO[0]!.address);
      (el as unknown as { requestAdd(group: string): void }).requestAdd('to');
      await el.updateComplete;
      expect(seen).toHaveLength(0);
    });

    it('refuses a direct subject-change request while locked and dispatches nothing', async () => {
      const el = await mount({ phase: 'editing', replyOrigin: { label: 'Replying to Avery Morgan' } });
      const seen: CustomEvent[] = [];
      el.addEventListener('aui-send-card-subject-change-requested', (event) => seen.push(event as CustomEvent));
      (el as unknown as { requestSubjectChange(value: string): void }).requestSubjectChange('A silently different subject');
      await el.updateComplete;
      expect(seen).toHaveLength(0);
    });

    it('still allows editing the body of a locked reply — the customer confirms the words, not the target', async () => {
      const el = await mount({ phase: 'editing', replyOrigin: { label: 'Replying to Avery Morgan' } });
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-body"]')).not.toBeNull();
    });
  });

  describe('the consent boundary', () => {
    it('renders no button of its own beyond reversible chip removal, and projects host controls through "actions"', async () => {
      const el = await mount();
      const send = document.createElement('button');
      send.slot = 'actions';
      send.textContent = 'Send';
      el.append(send);
      await el.updateComplete;

      expect(el.shadowRoot?.querySelector('slot[name="actions"]')).not.toBeNull();
      expect(send.getRootNode()).toBe(document);

      const ownButtons = [...(el.shadowRoot?.querySelectorAll('button') ?? [])];
      for (const button of ownButtons) {
        const label = (button.textContent || button.getAttribute('aria-label') || '').toLowerCase();
        expect(label).not.toMatch(/send|approve|confirm|allow|authorize/);
      }
    });

    it('declares no event carrying a send or approval decision', () => {
      for (const event of Object.values(SendCardEntry.events)) {
        expect(Object.keys(event.detail.shape)).not.toContain('decision');
        expect(Object.keys(event.detail.shape)).not.toContain('sent');
      }
    });

    it('never sends: it has no send-capable API, only proposal events the host validates', () => {
      expect(SendCardEntry.description).toMatch(/never sends/);
    });
  });

  describe('channel gating', () => {
    it('hides subject, Cc and Bcc for Teams and shows the target heading instead', async () => {
      const el = await mount({ channel: 'teams', heading: 'Ops channel', subject: '', cc: [], bcc: [] });
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-subject"]')).toBeNull();
      expect(el.shadowRoot?.querySelector('.recipients[data-group="cc"]')).toBeNull();
      expect(el.shadowRoot?.querySelector('.recipients-bcc')).toBeNull();
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-heading"]')?.textContent).toContain('Ops channel');
    });
  });

  describe('lifecycle phases', () => {
    it('keeps the action word through the flow via statusCopy, and disables editing once sending', async () => {
      const el = await mount({ phase: 'sending', statusCopy: 'Sending…' });
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-status"]')?.textContent).toBe('Sending…');
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-body"]')).toBeNull();
      expect(el.shadowRoot?.querySelector('.progress')).not.toBeNull();

      el.phase = 'sent';
      el.statusCopy = 'Sent';
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-status"]')?.textContent).toBe('Sent');
      expect(el.shadowRoot?.querySelector('.progress')).toBeNull();
    });

    it('re-enables editing when refused, so the customer can fix the draft and try again', async () => {
      const el = await mount({ phase: 'refused' });
      expect(el.shadowRoot?.querySelector('[data-testid="send-card-body"]')).not.toBeNull();
    });
  });

  it('renders empty and error states for incomplete or invalid controlled data', async () => {
    const empty = await mount({ to: [], heading: '', subject: '', body: '' });
    expect(empty.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');

    const badChannel = await mount({ channel: 'sms' as SendCard['channel'] });
    expect(badChannel.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

    const badRecipient = await mount({ to: [{ address: '' }] as unknown as SendCardRecipient[] });
    expect(badRecipient.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('SendCard catalog entry', () => {
  it('declares every required state and describes every prop', () => {
    for (const state of REQUIRED_STATES) expect(SendCardEntry.states[state]).toBeDefined();
    for (const schema of Object.values(SendCardEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('forwards every prop to the element', () => {
    const forwarded = new Set(SendCardEntry.elementProperties.map((property) => property.name));
    for (const prop of Object.keys(SendCardEntry.props.shape)) expect(forwarded.has(prop)).toBe(true);
  });

  it('declares the actions slot as the trust boundary it is', () => {
    const actions = SendCardEntry.slots?.find((slot) => slot.name === 'actions');
    expect(actions).toBeDefined();
    expect(actions?.description).toMatch(/light-DOM/);
  });

  it('accepts the host-projected actions child', () => {
    expect(SendCardEntry.acceptsChildren).toBe(true);
  });
});
