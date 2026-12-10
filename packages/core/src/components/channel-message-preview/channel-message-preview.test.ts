import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './channel-message-preview.js';
import { ChannelMessagePreviewEntry, type ChannelMessagePreview } from './channel-message-preview.js';

async function mount(props: Partial<ChannelMessagePreview> = {}): Promise<ChannelMessagePreview> {
  const el = document.createElement('aui-channel-message-preview') as ChannelMessagePreview;
  Object.assign(el, {
    destinationKind: 'channel', teamName: 'Account team', channelName: 'Renewals', authorName: 'Sam Rivera',
    segments: [{ type: 'mention', id: 'u1', label: 'Jordan Lee' }, { type: 'text', text: ' ready.\nSecond line' }, { type: 'break' }, { type: 'text', text: 'Third' }],
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const q = (el: ChannelMessagePreview, selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector);

describe('ChannelMessagePreview element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders the team and channel breadcrumb, author, mention pills and line breaks', async () => {
    const el = await mount();
    const crumbs = [...el.shadowRoot!.querySelectorAll('[part="destination"] li')].map((li) => li.textContent);
    expect(crumbs).toEqual(['Account team', 'Renewals']);
    expect(q(el, '[part="destination"] li[aria-current="location"]')?.textContent).toBe('Renewals');
    expect(q(el, 'aui-avatar')?.getAttribute('name')).toBe('Sam Rivera');
    const mention = q(el, '[part="mention"]')!;
    expect(mention.textContent).toBe('@Jordan Lee');
    expect(mention.dataset['mentionId']).toBe('u1');
    const body = q(el, '[part="body"]')!;
    expect(body.querySelectorAll('br')).toHaveLength(1);
    expect(body.textContent).toContain(' ready.\nSecond line');
  });

  it('renders chat participants as the destination', async () => {
    const el = await mount({ destinationKind: 'chat', channelName: '', participants: ['Jordan Lee', 'Priya Shah'] });
    expect(q(el, '[part="destination"] li[aria-current="location"]')?.textContent).toBe('Jordan Lee, Priya Shah');
    const leadingBlank = await mount({ destinationKind: 'chat', channelName: '', participants: ['', 'Priya Shah'] });
    expect(leadingBlank.shadowRoot?.querySelector('[part="state"]')).toBeNull();
  });

  it('never parses segment text as markup', async () => {
    const el = await mount({ segments: [{ type: 'text', text: '<img src=x onerror="alert(1)">' }, { type: 'mention', id: '<b>', label: '<script>x</script>' }] });
    expect(el.shadowRoot!.querySelector('[part="body"] img, [part="body"] script, [part="body"] b')).toBeNull();
    expect(q(el, '[part="body"]')?.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it('shows importance, reply context and attachments', async () => {
    const el = await mount({ importance: 'urgent', replyTo: { authorName: 'Jordan Lee', snippet: 'Where are we?' }, attachments: [{ key: 'a1', name: 'terms.pdf', kind: 'document', sizeBytes: null }] });
    expect(q(el, '[part="importance"]')?.textContent).toBe('Urgent');
    expect(q(el, '[part="reply-to"]')?.textContent).toContain('Replying to Jordan Lee');
    expect(q(el, '[part="attachments"] aui-attachment-chip')?.getAttribute('name')).toBe('terms.pdf');
    expect(q(el, '[part="importance"]')).not.toBeNull();
    expect((await mount({ importance: 'normal' })).shadowRoot!.querySelector('[part="importance"]')).toBeNull();
  });

  it('emits edit and send requests, and blocks send with a stated reason', async () => {
    const el = await mount();
    const seen: string[] = [];
    el.addEventListener('aui-channel-message-preview-edit-requested', () => seen.push('edit'));
    el.addEventListener('aui-channel-message-preview-send-requested', () => seen.push('send'));
    q(el, '[part="edit-button"]')!.click();
    q(el, '[part="send-button"]')!.click();
    expect(seen).toEqual(['edit', 'send']);

    el.blockedReason = 'You cannot post in this channel.'; await el.updateComplete;
    const send = q(el, '[part="send-button"]') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(send.getAttribute('aria-describedby')).toBe('blocked-reason');
    expect(q(el, '[part="blocked-reason"]')?.textContent).toBe('You cannot post in this channel.');
    send.click();
    expect(seen).toEqual(['edit', 'send']);

    el.blockedReason = ''; el.disabled = true; await el.updateComplete;
    q(el, '[part="edit-button"]')!.click();
    expect(seen).toEqual(['edit', 'send']);
  });

  it('uses honest empty and error fallbacks and keeps the preview while streaming or offline', async () => {
    expect((await mount({ segments: [] })).shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('empty');
    expect((await mount({ channelName: '' })).shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ authorName: '' })).shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('error');
    for (const state of ['streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(q(el, '[part="author"]')?.textContent).toBe('Sam Rivera');
      expect((q(el, '[part="send-button"]') as HTMLButtonElement).disabled).toBe(true);
    }
  });
});

describe('ChannelMessagePreview catalog entry', () => {
  it('declares states, described props, events and a valid preview', () => {
    for (const state of REQUIRED_STATES) expect(ChannelMessagePreviewEntry.states[state]).toBeDefined();
    for (const schema of Object.values(ChannelMessagePreviewEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(ChannelMessagePreviewEntry.events.Send?.browserName).toBe('aui-channel-message-preview-send-requested');
    expect(ChannelMessagePreviewEntry.props.safeParse(ChannelMessagePreviewEntry.preview?.props).success).toBe(true);
  });
});
