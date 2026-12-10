import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './message-thread.js';
import { MessageThreadEntry, type MessageThread, type MessageThreadMessage } from './message-thread.js';

const MESSAGES: MessageThreadMessage[] = [
  { key: 'm1', senderName: 'Jordan Lee', sentAtLabel: 'Mon 4:12 PM', bodyText: 'First question?' },
  { key: 'm2', senderName: 'Sam Rivera', senderAddress: 'sam@example.org', sentAtLabel: 'Tue 9:41 AM', sentAt: '2026-09-15T09:41:00Z', to: ['Jordan Lee'], cc: ['Priya Shah'], bodyText: 'Line one\nLine two', quotedText: 'First question?', attachments: [{ key: 'a1', name: 'terms.pdf', kind: 'document', sizeBytes: 1024 }] },
];

async function mount(props: Partial<MessageThread> = {}): Promise<MessageThread> {
  const el = document.createElement('aui-message-thread') as MessageThread;
  Object.assign(el, { subject: 'Renewal', messages: MESSAGES, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const q = <T extends Element = HTMLElement>(el: MessageThread, selector: string) => el.shadowRoot!.querySelector<T & Element>(selector) as T | null;
const qa = (el: MessageThread, selector: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(selector)];

describe('MessageThread element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('collapses every message but the latest, and toggles one or all', async () => {
    const el = await mount();
    const headers = qa(el, '[part="message-header"]');
    expect(headers.map((header) => header.getAttribute('aria-expanded'))).toEqual(['false', 'true']);
    expect(q(el, '#body-0')?.hasAttribute('hidden')).toBe(true);
    expect(qa(el, '[part="snippet"]')[0]?.textContent).toBe('First question?');
    expect(q(el, '#body-1')?.hasAttribute('hidden')).toBe(false);

    headers[0]!.click(); await el.updateComplete;
    expect(qa(el, '[part="message-header"]')[0]?.getAttribute('aria-expanded')).toBe('true');
    expect(q(el, '[part="expand-all"]')?.textContent).toBe('Collapse all');

    q<HTMLButtonElement>(el, '[part="expand-all"]')!.click(); await el.updateComplete;
    expect(qa(el, '[part="message-header"]').every((header) => header.getAttribute('aria-expanded') === 'false')).toBe(true);
    q<HTMLButtonElement>(el, '[part="expand-all"]')!.click(); await el.updateComplete;
    expect(qa(el, '[part="message-header"]').every((header) => header.getAttribute('aria-expanded') === 'true')).toBe(true);
  });

  it('renders recipients, time, attachments and folded quoted history', async () => {
    const el = await mount();
    expect(q(el, '#body-1 [part="recipients"]')?.textContent).toContain('Priya Shah');
    expect(qa(el, 'time')[1]?.getAttribute('datetime')).toBe('2026-09-15T09:41:00Z');
    expect(q(el, '#body-1 aui-attachment-chip')?.getAttribute('name')).toBe('terms.pdf');
    const toggle = q<HTMLButtonElement>(el, '#body-1 [part="quote-toggle"]')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(q(el, '#quoted-1')?.hasAttribute('hidden')).toBe(true);
    toggle.click(); await el.updateComplete;
    expect(q(el, '#quoted-1')?.hasAttribute('hidden')).toBe(false);
    expect(q(el, '#body-1 [part="quote-toggle"]')?.textContent).toBe('Hide quoted text');
  });

  it('renders hostile bodies as inert text and exposes a slot for host-sanitized markup', async () => {
    const el = await mount({ messages: [{ key: 'x', senderName: '<b>Eve</b>', sentAtLabel: 'now', bodyText: '<img src=x onerror="alert(1)"><script>alert(2)</script>' }] });
    const body = q(el, '#body-0 [part="body"]')!;
    expect(body.textContent).toContain('<script>alert(2)</script>');
    expect(el.shadowRoot!.querySelector('img, script, b')).toBeNull();
    expect(body.querySelector('slot[name="body-0"]')).not.toBeNull();
  });

  it('reveals the quote toggle when a host projects quoted history after the first render', async () => {
    const el = await mount({ messages: [{ key: 'q', senderName: 'Sam', sentAtLabel: 'now', bodyText: 'Reply' }] });
    expect(q(el, '.quoted-region')?.hasAttribute('hidden')).toBe(true);
    const quoted = document.createElement('div');
    quoted.slot = 'quoted-0';
    quoted.textContent = 'Earlier message';
    el.append(quoted);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    expect(q(el, '.quoted-region')?.hasAttribute('hidden')).toBe(false);
  });

  it('refuses duplicate message keys as an error, in the element and the schema', async () => {
    const duplicate = [{ key: 'd', senderName: 'A', sentAtLabel: '1' }, { key: 'd', senderName: 'B', sentAtLabel: '2' }];
    expect((await mount({ messages: duplicate })).shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('error');
    expect(MessageThreadEntry.props.shape.messages.safeParse(duplicate).success).toBe(false);
  });

  it('emits reply, reply all and forward with the message key', async () => {
    const el = await mount();
    const seen: Array<[string, unknown]> = [];
    for (const name of ['reply', 'reply-all', 'forward']) {
      document.body.addEventListener(`aui-message-thread-${name}-requested`, (event) => seen.push([name, (event as CustomEvent).detail]));
    }
    q<HTMLButtonElement>(el, '#body-1 [part="reply-button"]')!.click();
    q<HTMLButtonElement>(el, '#body-1 [part="reply-all-button"]')!.click();
    q<HTMLButtonElement>(el, '#body-1 [part="forward-button"]')!.click();
    expect(seen).toEqual([['reply', { messageKey: 'm2' }], ['reply-all', { messageKey: 'm2' }], ['forward', { messageKey: 'm2' }]]);
  });

  it('shows the draft as a comparison with warnings, and blocks send with a stated reason', async () => {
    const el = await mount({
      draft: { text: 'Revised reply', originalText: 'Original reply', to: ['Sam Rivera'] },
      recipientWarnings: [{ key: 'ext', tone: 'caution', title: '1 recipient is external' }],
      sendBlockedReason: 'Remove the external recipient first.',
    });
    const diff = q(el, '[part="draft-body"] aui-diff')!;
    expect(diff.getAttribute('before')).toBe('Original reply');
    expect(diff.getAttribute('after')).toBe('Revised reply');
    expect(q(el, '[part="recipient-warnings"] aui-callout')?.getAttribute('tone')).toBe('caution');
    const send = q<HTMLButtonElement>(el, '[part="send-draft-button"]')!;
    expect(send.disabled).toBe(true);
    expect(send.getAttribute('aria-describedby')).toBe('blocked-reason');
    expect(q(el, '[part="send-blocked-reason"]')?.textContent).toBe('Remove the external recipient first.');

    const sends: unknown[] = []; const edits: unknown[] = [];
    el.addEventListener('aui-message-thread-send-draft-requested', (event) => sends.push((event as CustomEvent).detail));
    el.addEventListener('aui-message-thread-edit-draft-requested', (event) => edits.push((event as CustomEvent).detail));
    send.click();
    q<HTMLButtonElement>(el, '[part="edit-draft-button"]')!.click();
    expect(sends).toEqual([]);
    expect(edits).toEqual([{ inReplyToKey: 'm2' }]);

    el.sendBlockedReason = ''; await el.updateComplete;
    q<HTMLButtonElement>(el, '[part="send-draft-button"]')!.click();
    expect(sends).toEqual([{ inReplyToKey: 'm2' }]);
  });

  it('renders a plain draft without a comparison when there is no original', async () => {
    const el = await mount({ draft: { text: 'Plain draft' } });
    expect(q(el, '[part="draft-body"] aui-diff')).toBeNull();
    expect(q(el, '.draft-text')?.textContent).toBe('Plain draft');
  });

  it('uses honest empty and error fallbacks and keeps messages under streaming and offline', async () => {
    expect((await mount({ messages: [] })).shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('empty');
    expect((await mount({ messages: [{ key: 'z', senderName: ' ', sentAtLabel: '' }] })).shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('error');
    for (const state of ['streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(qa(el, '[part="message"]')).toHaveLength(2);
      expect(q(el, `[part="state"][data-kind="${state}"]`)).not.toBeNull();
      const replies: Event[] = [];
      el.addEventListener('aui-message-thread-reply-requested', (event) => replies.push(event));
      q<HTMLButtonElement>(el, '#body-1 [part="reply-button"]')!.click();
      expect(replies).toHaveLength(0);
    }
  });
});

describe('MessageThread catalog entry', () => {
  it('declares states, described props, events and parts', () => {
    for (const state of REQUIRED_STATES) expect(MessageThreadEntry.states[state]).toBeDefined();
    for (const schema of Object.values(MessageThreadEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(Object.values(MessageThreadEntry.events).map((event) => event.browserName)).toEqual([
      'aui-message-thread-reply-requested', 'aui-message-thread-reply-all-requested', 'aui-message-thread-forward-requested',
      'aui-message-thread-send-draft-requested', 'aui-message-thread-edit-draft-requested',
    ]);
    expect(MessageThreadEntry.props.safeParse(MessageThreadEntry.preview?.props).success).toBe(true);
  });
});
