import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './reasoning-panel.js';
import { ReasoningPanelEntry, type ReasoningPanel } from './reasoning-panel.js';

async function mount(props: Partial<ReasoningPanel> = {}): Promise<ReasoningPanel> {
  const el = document.createElement('aui-reasoning-panel') as ReasoningPanel;
  Object.assign(el, {
    label: 'Why this is recommended',
    summary: 'Adoption is healthy, but onboarding delays make the renewal timing fragile.',
    detail: 'Usage remains healthy. Implementation milestones are more than 30 days late.',
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('ReasoningPanel element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('keeps the concise rationale visible while detail is collapsed', async () => {
    const el = await mount();
    const trigger = el.shadowRoot?.querySelector<HTMLButtonElement>('.trigger');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(el.shadowRoot?.querySelector('.summary-text')?.textContent).toContain('Adoption is healthy');
    expect(el.shadowRoot?.querySelector<HTMLElement>('.detail')?.hidden).toBe(true);
  });

  it('requests disclosure without mutating host-controlled open state', async () => {
    const el = await mount();
    const events: unknown[] = [];
    document.body.addEventListener('aui-reasoning-toggled', (event) => events.push((event as CustomEvent).detail));
    el.shadowRoot?.querySelector<HTMLButtonElement>('.trigger')?.click();
    await el.updateComplete;
    expect(el.open).toBe(false);
    expect(el.shadowRoot?.querySelector('.trigger')?.getAttribute('aria-expanded')).toBe('false');
    expect(events).toEqual([{ open: true }]);

    el.open = true;
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>('.trigger')?.click();
    await el.updateComplete;
    expect(el.open).toBe(true);
    expect(el.shadowRoot?.querySelector('.trigger')?.getAttribute('aria-expanded')).toBe('true');
    expect(el.shadowRoot?.querySelector<HTMLElement>('.detail')?.hidden).toBe(false);
    expect(events).toEqual([{ open: true }, { open: false }]);
  });

  it('keeps trigger focus stable across host-controlled expansion and collapse', async () => {
    const el = await mount();
    const trigger = el.shadowRoot?.querySelector<HTMLButtonElement>('.trigger');
    trigger?.focus();

    el.open = true;
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBe(trigger);

    el.open = false;
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBe(trigger);
  });

  it('renders shareable rationale as inert text', async () => {
    const el = await mount({ detail: '<img src=x onerror=alert(1)> **not Markdown**', open: true });
    expect(el.shadowRoot?.querySelector('.detail')?.textContent).toBe('<img src=x onerror=alert(1)> **not Markdown**');
    expect(el.shadowRoot?.querySelector('.detail img, .detail strong')).toBeNull();
  });

  it('does not render a fake disclosure control when there is no detail', async () => {
    const el = await mount({ detail: '', open: true });
    expect(el.shadowRoot?.querySelector('.trigger')).toBeNull();
    expect(el.shadowRoot?.querySelector('.static-summary')).not.toBeNull();
    expect(el.shadowRoot?.querySelector<HTMLElement>('.chevron')?.hidden).toBe(true);
  });

  it('does not impose a heading level on the host document', async () => {
    const el = await mount({ detail: '' });
    const section = el.shadowRoot?.querySelector('section');
    expect(el.shadowRoot?.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
    expect(section?.getAttribute('aria-labelledby')).toBe('reasoning-label');
    expect(el.shadowRoot?.querySelector('#reasoning-label')?.textContent).toBe('Why this is recommended');
  });

  it('retains known rationale while loading, streaming, or offline', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.state).toBe(state);
      expect(el.shadowRoot?.querySelector('.summary-text')?.textContent).toContain('Adoption is healthy');
      expect(el.shadowRoot?.querySelector('.state-notice')?.getAttribute('data-kind')).toBe(state);
      expect(el.shadowRoot?.querySelector('.root')?.getAttribute('aria-busy')).toBe(state === 'streaming' ? 'true' : null);
    }
  });

  it('bounds oversized direct-property content and names each omission', async () => {
    const summary = `summary-start-${'s'.repeat(4_000)}-summary-end`;
    const detail = `detail-start-${'d'.repeat(40_000)}-detail-end`;
    const el = await mount({ summary, detail, open: true });
    const summaryNode = el.shadowRoot?.querySelector('.summary-text');
    const detailNode = el.shadowRoot?.querySelector('.detail');

    expect(summaryNode?.textContent).toContain('summary-start-');
    expect(summaryNode?.textContent).toContain('-summary-end');
    expect(summaryNode?.textContent).not.toContain('s'.repeat(2_001));
    expect(detailNode?.textContent).toContain('detail-start-');
    expect(detailNode?.textContent).toContain('-detail-end');
    expect(detailNode?.textContent).not.toContain('d'.repeat(20_001));
    expect(el.shadowRoot?.querySelectorAll('[part~="omission"]')).toHaveLength(2);
    expect(el.shadowRoot?.textContent).toContain('Middle content omitted from this bounded preview.');
  });

  it('announces only fresh streamed updates through one stable bounded live region', async () => {
    const el = await mount({ state: 'streaming' });
    const region = el.shadowRoot?.querySelector<HTMLElement>('.announcement');
    expect(region?.textContent).toBe('');

    el.summary += ' New evidence arrived.';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')).toBe(region);
    expect(region?.textContent).toBe('Rationale summary updated: New evidence arrived.');

    el.detail = 'x'.repeat(2_000);
    await el.updateComplete;
    expect(region?.textContent?.length).toBeLessThan(600);

    el.state = 'ready';
    await el.updateComplete;
    expect(region?.textContent).toBe('');
  });

  it('clears a pending live announcement when disconnected', async () => {
    const el = await mount({ state: 'streaming' });
    el.summary += ' Fresh detail.';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toContain('Fresh detail.');

    el.remove();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.announcement')?.textContent).toBe('');
  });

  it('uses honest empty and malformed states', async () => {
    const empty = await mount({ summary: '', detail: '' });
    expect(empty.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');

    const unnamed = await mount({ label: '' });
    expect(unnamed.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

    const detailWithoutSummary = await mount({ summary: '', detail: 'Unidentified detail' });
    expect(detailWithoutSummary.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('ReasoningPanel catalog entry', () => {
  it('declares every state and keeps protocol/private reasoning out of its data shape', () => {
    for (const state of REQUIRED_STATES) expect(ReasoningPanelEntry.states[state]).toBeDefined();
    for (const schema of Object.values(ReasoningPanelEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(Object.keys(ReasoningPanelEntry.props.shape).sort()).toEqual(['detail', 'label', 'open', 'state', 'summary']);
  });

  it('rejects payload strings beyond the finite render contract', () => {
    const valid = {
      label: 'l'.repeat(200),
      summary: 's'.repeat(2_000),
      detail: 'd'.repeat(20_000),
      state: 'ready' as const,
    };
    expect(ReasoningPanelEntry.props.safeParse(valid).success).toBe(true);
    expect(ReasoningPanelEntry.props.safeParse({ ...valid, label: 'l'.repeat(201) }).success).toBe(false);
    expect(ReasoningPanelEntry.props.safeParse({ ...valid, summary: 's'.repeat(2_001) }).success).toBe(false);
    expect(ReasoningPanelEntry.props.safeParse({ ...valid, detail: 'd'.repeat(20_001) }).success).toBe(false);
  });

  it('declares its disclosure event and adaptation parts', () => {
    expect(ReasoningPanelEntry.events.Toggled?.browserName).toBe('aui-reasoning-toggled');
    expect(ReasoningPanelEntry.acceptsChildren).toBe(false);
    expect([...ReasoningPanelEntry.parts].sort()).toEqual(
      [
      'chevron',
      'detail',
      'heading',
      'label',
      'mark',
      'omission',
      'root',
      'state',
      'state-action',
      'state-glyph',
      'summary',
      'trigger',
    ].sort(),
    );
  });
});


describe('ReasoningPanel state design', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the round mark beside the label while loading', async () => {
    const el = await mount({ summary: '', detail: '', state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelector('.sk-row > .sk-circle')).not.toBeNull();
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the rationale on screen with the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.summary-text')?.textContent).toContain('Adoption is healthy');
    expect(el.shadowRoot?.querySelector('.state-notice .state-dots')).not.toBeNull();
  });

  it('keeps the rationale under offline and marks it stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.summary-text')?.textContent).toContain('Adoption is healthy');
    expect(el.shadowRoot?.querySelector('.state-notice .state-stale:not([hidden])')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('gives the %s state its own glyph', async (state) => {
    const el = await mount({ summary: '', detail: '', state });
    expect(el.shadowRoot?.querySelector('[part~="state-glyph"]')).not.toBeNull();
  });
});
