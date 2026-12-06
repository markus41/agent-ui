import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LitElement } from 'lit';
import {
  clearLocaleContext,
  createLocaleContext,
  setLocaleContext,
  type MessageRequest,
} from './localization.js';
import './components/list-row/list-row.js';
import './components/members-table/members-table.js';
import './components/number-input/number-input.js';
import './components/popover/popover.js';
import './components/progress/progress.js';
import './components/prompt-composer/prompt-composer.js';
import './components/reasoning-panel/reasoning-panel.js';
import './components/resize-handle/resize-handle.js';
import './components/source-chips/source-chips.js';
import './components/split-shell/split-shell.js';
import './components/stepper/stepper.js';
import './components/toast/toast.js';
import { buildWidgetHtml } from './components/surface-shell/embedded/build-widget.js';

type Mounted = LitElement & Record<string, unknown>;

async function mount(tag: string, props: Record<string, unknown> = {}): Promise<Mounted> {
  const element = document.createElement(tag) as Mounted;
  Object.assign(element, props);
  document.body.append(element);
  await element.updateComplete;
  return element;
}

describe('localization wave E', () => {
  const requests = new Map<string, MessageRequest>();

  beforeEach(() => {
    document.body.innerHTML = '';
    requests.clear();
    setLocaleContext(document, {
      messages: (request) => {
        requests.set(request.id, request);
        return `[${request.id}]`;
      },
    });
  });

  afterEach(() => clearLocaleContext(document));

  it('routes exposed controls, status words, and generated accessible copy through stable keys', async () => {
    const row = await mount('aui-list-row', {
      title: 'Quarterly report',
      menuItems: [{ id: 'open', label: 'Open' }],
    });
    expect(row.shadowRoot?.querySelector('.menu')?.getAttribute('aria-label')).toBe('[listRow.moreActions]');

    const members = await mount('aui-members-table', {
      members: [{ id: 'ada', name: 'Ada', role: 'Owner', standing: 'active' }],
    });
    expect(members.shadowRoot?.querySelector('.root')?.getAttribute('aria-label')).toBe('[membersTable.label]');
    // Native-table markup since the members-table semantics fix: the column
    // headers are <th scope="col"> now, not role="columnheader" spans. Same
    // localized values, same order — only the structural selector moved.
    expect([...members.shadowRoot?.querySelectorAll('thead th') ?? []].map((node) => node.textContent?.trim()))
      .toEqual(['[membersTable.name]', '[membersTable.role]', '[membersTable.status]', '[membersTable.actions]']);
    expect(members.shadowRoot?.querySelector('.menu-button')?.getAttribute('aria-label')).toBe('[membersTable.manage]');
    expect(members.shadowRoot?.querySelector('aui-status-pill')?.getAttribute('label'))
      .toBe('[membersTable.standing.active]');

    const number = await mount('aui-number-input', { label: 'Seats', value: 2, min: 0, max: 10 });
    expect(number.shadowRoot?.querySelector('[part="decrement"]')?.getAttribute('aria-label')).toBe('[numberInput.decrease]');
    expect(number.shadowRoot?.querySelector('[part="increment"]')?.getAttribute('aria-label')).toBe('[numberInput.increase]');

    const popover = await mount('aui-popover', { open: true, heading: 'Details', dismissible: true });
    expect(popover.shadowRoot?.querySelector('.dismiss')?.textContent?.trim()).toBe('[popover.close]');

    const progress = await mount('aui-progress', { label: 'Upload', value: 1, max: 4, showValue: true });
    expect(progress.shadowRoot?.querySelector('.value')?.textContent).toBe('[progress.percent]');
    const unknown = await mount('aui-progress', { label: 'Upload' });
    expect(unknown.shadowRoot?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext'))
      .toBe('[progress.unknownExtent]');

    const composer = await mount('aui-prompt-composer', { value: 'Hello' });
    expect(composer.shadowRoot?.querySelector('textarea')?.getAttribute('aria-label')).toBe('[promptComposer.label]');
    expect(composer.shadowRoot?.querySelector('.send')?.textContent?.trim()).toBe('[promptComposer.send]');

    const reasoning = await mount('aui-reasoning-panel', {
      label: 'Rationale', summary: 'Summary', detail: 'Detail', open: true,
    });
    expect(reasoning.shadowRoot?.querySelector('.detail')?.getAttribute('aria-label')).toBe('[reasoningPanel.details]');

    const resize = await mount('aui-resize-handle', { label: 'Resize sidebar', value: 320, min: 160, max: 640 });
    expect(resize.shadowRoot?.querySelector('[role="separator"]')?.getAttribute('aria-valuetext'))
      .toBe('[resizeHandle.valuePixels]');

    const chips = await mount('aui-source-chips', {
      sources: [{ id: 'a', label: 'A', kind: 'File' }, { id: 'b', label: 'B', kind: 'File' }],
      max: 1,
    });
    const overflow = chips.shadowRoot?.querySelector<HTMLButtonElement>('.overflow');
    expect(overflow?.textContent?.trim()).toBe('[sourceChips.more]');
    overflow?.click();
    await chips.updateComplete;
    expect(chips.shadowRoot?.querySelector('.overflow')?.textContent?.trim()).toBe('[sourceChips.showFewer]');

    const collapsed = await mount('aui-split-shell', { primaryWidth: 320, collapsed: true });
    expect(collapsed.shadowRoot?.querySelector('.expand')?.getAttribute('aria-label')).toBe('[splitShell.expand]');
    const split = await mount('aui-split-shell', { primaryWidth: 320 });
    expect(split.shadowRoot?.querySelector('aui-resize-handle')?.getAttribute('label')).toBe('[splitShell.resize]');

    const stepper = await mount('aui-stepper', {
      steps: [{ id: 'a', label: 'A', status: 'pending' }, { id: 'b', label: 'B', status: 'done' }],
      current: 'a',
    });
    expect([...stepper.shadowRoot?.querySelectorAll('.step-status') ?? []].map((node) => node.textContent))
      .toEqual(['[stepper.status.current]', '[stepper.status.done]']);

    const toast = await mount('aui-toast', { message: 'Saved', dismissible: true });
    expect(toast.shadowRoot?.querySelector('[part="dismiss"]')?.textContent?.trim()).toBe('[toast.dismiss]');

    expect(buildWidgetHtml('', createLocaleContext({ messages: ({ id }) => `[${id}]` })))
      .toContain('<title>[embeddedWidget.title]</title>');
    expect(buildWidgetHtml('', createLocaleContext({ messages: () => '</title><script>alert(1)</script>' })))
      .toContain('<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>');

    expect(Object.fromEntries([...requests].map(([id, request]) => [id, request.defaultMessage]))).toMatchObject({
      'listRow.moreActions': 'More actions for {title}',
      'membersTable.manage': 'Manage {name}',
      'membersTable.standing.active': 'active',
      'numberInput.decrease': 'Decrease {label}',
      'numberInput.increase': 'Increase {label}',
      'popover.close': 'Close',
      'progress.percent': '{percent}%',
      'progress.unknownExtent': 'Still working, how much is left is unknown',
      'promptComposer.label': 'Message',
      'promptComposer.send': 'Send',
      'reasoningPanel.details': '{label} details',
      'resizeHandle.valuePixels': '{value} pixels',
      'sourceChips.more': '+{count} more',
      'sourceChips.showFewer': 'Show fewer',
      'splitShell.expand': 'Expand the panel',
      'splitShell.resize': 'Resize the panel',
      'stepper.status.current': 'Answering now',
      'stepper.status.done': 'Answered',
      'toast.dismiss': 'Dismiss',
    });
  });

  it('preserves explicitly supplied public labels', async () => {
    const members = await mount('aui-members-table', {
      label: 'Access list',
      nameLabel: 'Person',
      roleLabel: 'Permission',
      standingLabel: 'Standing',
      menuLabel: 'Open person actions',
      members: [{ id: 'ada', name: 'Ada', role: 'Owner', standing: 'active' }],
    });
    expect(members.shadowRoot?.querySelector('.root')?.getAttribute('aria-label')).toBe('Access list');
    expect([...members.shadowRoot?.querySelectorAll('thead th') ?? []].slice(0, 3).map((node) => node.textContent?.trim()))
      .toEqual(['Person', 'Permission', 'Standing']);
    expect(members.shadowRoot?.querySelector('.menu-button')?.getAttribute('aria-label')).toBe('Open person actions');

    const composer = await mount('aui-prompt-composer', {
      label: 'Ask a question', sendLabel: 'Ask', value: 'Hello',
    });
    expect(composer.shadowRoot?.querySelector('textarea')?.getAttribute('aria-label')).toBe('Ask a question');
    expect(composer.shadowRoot?.querySelector('.send')?.textContent?.trim()).toBe('Ask');

    const split = await mount('aui-split-shell', { primaryWidth: 320, handleLabel: 'Resize navigation' });
    expect(split.shadowRoot?.querySelector('aui-resize-handle')?.getAttribute('label')).toBe('Resize navigation');
  });

  it('rerenders localized copy when the nearest provider changes', async () => {
    const composer = await mount('aui-prompt-composer', { value: 'Hello' });
    expect(composer.shadowRoot?.querySelector('.send')?.textContent?.trim()).toBe('[promptComposer.send]');

    setLocaleContext(document, { messages: ({ id }) => `<${id}>` });
    await composer.updateComplete;
    expect(composer.shadowRoot?.querySelector('.send')?.textContent?.trim()).toBe('<promptComposer.send>');
  });
});
