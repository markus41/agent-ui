import { describe, it, expect, beforeEach } from 'vitest';
import './diff-view.js';
import { DiffViewEntry, type DiffView } from './diff-view.js';

async function mount(props: Partial<DiffView> = {}): Promise<DiffView> {
  const el = document.createElement('aui-diff') as DiffView;
  Object.assign(el, props);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: DiffView, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('DiffView element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows both values verbatim in their panes', async () => {
    const el = await mount({ beforeText: 'timeout = 30', afterText: 'timeout = 300' });
    expect(text(el, '.pane[data-side="before"] pre')).toBe('timeout = 30');
    expect(text(el, '.pane[data-side="after"] pre')).toBe('timeout = 300');
  });

  it('renders adversarial markup as text instead of HTML', async () => {
    const hostile = '<img src=x onerror="globalThis.compromised=true"><script>compromised()</script>';
    const el = await mount({ beforeText: hostile, afterText: hostile });

    expect(text(el, '.pane[data-side="before"] pre')).toBe(hostile);
    expect(el.shadowRoot?.querySelector('img, script')).toBeNull();
  });

  it('bounds long values without changing the host-owned strings', async () => {
    const longValue = Array.from({ length: 1_000 }, (_, index) => `line-${index}`).join('\n');
    const el = await mount({ beforeText: longValue, afterText: 'short' });
    const before = el.shadowRoot?.querySelector('.pane[data-side="before"]');
    const preview = before?.querySelector('pre');
    const omission = before?.querySelector('.omission');

    expect(el.beforeText).toBe(longValue);
    expect(preview?.textContent).toContain('line-0');
    expect(preview?.textContent).not.toContain('line-500');
    expect(preview?.textContent).toContain('line-999');
    expect(preview?.querySelectorAll('*')).toHaveLength(1);
    expect(preview?.getAttribute('aria-describedby')).toBe(omission?.id);
    expect(omission?.textContent).toContain('limited to 200 lines');
    expect(el.shadowRoot?.querySelector('.pane[data-side="after"] .omission')).toBeNull();
  });

  it('keeps 200 lines complete and truncates once a value reaches 201 lines', async () => {
    const twoHundred = Array.from({ length: 200 }, (_, index) => `line-${index}`).join('\r\n');
    const el = await mount({ beforeText: twoHundred, afterText: '' });

    expect(el.shadowRoot?.querySelector('.pane[data-side="before"] .omission')).toBeNull();

    el.beforeText = `${twoHundred}\r\nline-200`;
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('.pane[data-side="before"] .omission')).not.toBeNull();
  });

  it('bounds one adversarially long line and preserves complete surrogate pairs', async () => {
    const longValue = `${'🧪'.repeat(6_000)}middle${'🧪'.repeat(6_000)}`;
    const el = await mount({ beforeText: longValue, afterText: '' });
    const preview = el.shadowRoot?.querySelector('.pane[data-side="before"] pre')?.textContent ?? '';

    expect(preview).not.toContain('middle');
    expect(preview).not.toContain('\uFFFD');
    expect(preview.length).toBeLessThan(longValue.length);
  });

  it('labels the panes Before/After unless the consumer renames them', async () => {
    const el = await mount({ beforeText: 'a', afterText: 'b' });
    expect(text(el, '.pane[data-side="before"] .pane-label')).toBe('Before');
    expect(text(el, '.pane[data-side="after"] .pane-label')).toBe('After');
    const renamed = await mount({ beforeText: 'a', afterText: 'b', beforeLabel: 'Now', afterLabel: 'Becomes' });
    expect(text(renamed, '.pane[data-side="before"] .pane-label')).toBe('Now');
    expect(text(renamed, '.pane[data-side="after"] .pane-label')).toBe('Becomes');
  });

  it('bounds pane labels in display and in the accessible names they provide', async () => {
    const longLabel = '🧪'.repeat(100);
    const el = await mount({ beforeText: 'a', afterText: 'b', beforeLabel: longLabel });
    const label = el.shadowRoot?.querySelector<HTMLElement>('.pane[data-side="before"] .pane-label');
    const pane = el.shadowRoot?.querySelector<HTMLElement>('.pane[data-side="before"] pre');
    const renderedLabel = label?.textContent ?? '';
    const styles = getComputedStyle(label!);

    expect(el.beforeLabel).toBe(longLabel);
    expect(renderedLabel.length).toBeLessThanOrEqual(128);
    expect(renderedLabel.endsWith('…')).toBe(true);
    expect(renderedLabel).not.toContain('\uFFFD');
    expect(pane?.getAttribute('aria-labelledby')).toBe(label?.id);
    expect(el.shadowRoot?.getElementById(label!.id)?.textContent).toBe(renderedLabel);
    expect(styles.maxBlockSize).not.toBe('none');
    expect(styles.maxBlockSize).not.toBe('');
    expect(styles.overflow).toBe('hidden');
  });

  it('hides the panes and announces the designed state when not ready', async () => {
    const el = await mount({ beforeText: 'a', afterText: 'b', state: 'error' });
    expect(el.shadowRoot?.querySelector('.panes')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('alert');
    expect(text(el, '.state-title')).not.toBe('');
  });

  it('draws two panes side by side while loading, and no words in them', async () => {
    const el = await mount({
      beforeText: 'a',
      afterText: 'b',
      state: 'loading',
      fieldChanges: [{ key: 'amount', label: 'Amount', before: 12000, after: 13500 }],
    });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-row > .sk-block').length).toBe(2);
    expect(skeleton?.textContent?.trim()).toBe('');
    expect(el.shadowRoot?.querySelector('.state-keep [part="field-comparison"]')).not.toBeNull();
  });

  it('keeps both panes readable while the change is still arriving', async () => {
    const el = await mount({ beforeText: 'timeout = 30', afterText: 'timeout = 3', state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.panes')?.hasAttribute('hidden')).toBe(false);
    expect(text(el, '.pane[data-side="before"] pre')).toBe('timeout = 30');
    expect(el.shadowRoot?.querySelector('.state .state-dots')).not.toBeNull();
  });

  it('keeps the comparison when offline and marks it stale', async () => {
    const el = await mount({ beforeText: 'a', afterText: 'b', state: 'offline' });
    expect(el.shadowRoot?.querySelector('.panes')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state .state-stale:not([hidden])')).not.toBeNull();
  });

  it('renders readable business fields with accept and revert controls', async () => {
    const el = await mount({
      fieldChanges: [{ key: 'amount', label: 'Amount', before: 12000, after: 13500, format: 'currency', currency: 'USD' }],
    });
    expect(el.fieldChanges).toHaveLength(1);
    expect(el.shadowRoot?.querySelector('[part="field-comparison"]')).not.toBeNull();
    expect(text(el, '.field-change dd')).toContain('$12,000.00');
    expect(el.shadowRoot?.querySelectorAll('.field-actions button')).toHaveLength(2);
  });
});

describe('DiffView entry', () => {
  it('registers the aui-diff tag the installer consumes', () => {
    expect(DiffViewEntry.tagName).toBe('aui-diff');
  });

  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(DiffViewEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(DiffViewEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });
});

import { describeExpandContract, type ExpandableElement } from '../../expandable.test-helper.js';

describeExpandContract({
  eventName: 'aui-diff-expand-requested',
  name: 'DiffView',
  // Both pane headings, because what a diff expands is the COMPARISON; the
  // default labels are the ones a host that named neither pane ends up with.
  surfaceName: 'Before and After',
  mount: async (props) =>
    (await mount({
      beforeText: 'Net 30',
      afterText: 'Net 45',
      ...(props as Partial<DiffView>),
    })) as unknown as ExpandableElement,
});
