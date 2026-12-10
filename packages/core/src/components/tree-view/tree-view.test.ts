import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './tree-view.js';
import { TreeViewEntry, type TreeNode, type TreeView } from './tree-view.js';

const NODES: TreeNode[] = [
  { key: 'site', label: 'Team site', kind: 'site' },
  { key: 'docs', parentKey: 'site', label: 'Documents', kind: 'library', hasChildren: true },
  { key: 'archive', parentKey: 'site', label: 'Archive', kind: 'folder', disabled: true, disabledReason: 'Read only' },
  { key: 'projects', label: 'Projects', kind: 'site', hasChildren: true },
];
const withDocs = (patch: Partial<TreeNode>) => NODES.map((node) => (node.key === 'docs' ? { ...node, ...patch } : node));

async function mount(props: Partial<TreeView> = {}): Promise<TreeView> {
  const el = document.createElement('aui-tree-view') as TreeView;
  Object.assign(el, { label: 'Locations', nodes: NODES, expandedKeys: ['site'], ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const items = (el: TreeView) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')];
const byKey = (el: TreeView, key: string) => items(el).find((item) => item.dataset.key === key)!;
async function press(el: TreeView, target: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, ...init }));
  await el.updateComplete;
  await el.updateComplete;
}

describe('TreeView element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders a flat ARIA tree with level, set size, position, and one tab stop', async () => {
    const el = await mount();
    const tree = el.shadowRoot!.querySelector('[role="tree"]')!;
    expect(tree.getAttribute('aria-label')).toBe('Locations');
    expect(items(el).map((item) => item.dataset.key)).toEqual(['site', 'docs', 'archive', 'projects']);
    const docs = byKey(el, 'docs');
    expect(docs.getAttribute('aria-level')).toBe('2');
    expect(docs.getAttribute('aria-setsize')).toBe('2');
    expect(docs.getAttribute('aria-posinset')).toBe('1');
    expect(docs.getAttribute('aria-expanded')).toBe('false');
    expect(byKey(el, 'site').getAttribute('aria-expanded')).toBe('true');
    expect(items(el).filter((item) => item.tabIndex === 0)).toHaveLength(1);
    expect(byKey(el, 'docs').dataset.kind).toBe('library');
  });

  it('asks the host for lazy children and shows per-branch loading and error', async () => {
    const el = await mount();
    const events: unknown[] = [];
    el.addEventListener('aui-tree-view-expand-changed', (event) => events.push((event as CustomEvent).detail));
    await press(el, byKey(el, 'docs'), 'ArrowRight');
    expect(events).toEqual([{ key: 'docs', expanded: true, loadChildren: true }]);

    el.nodes = withDocs({ childrenStatus: 'loading' });
    await el.updateComplete;
    expect(byKey(el, 'docs').getAttribute('aria-busy')).toBe('true');
    expect(byKey(el, 'docs').querySelector('.status')?.textContent).toBe('Loading…');

    el.nodes = withDocs({ childrenStatus: 'error', childrenError: 'The library is unavailable.' });
    await el.updateComplete;
    const docs = byKey(el, 'docs');
    expect(docs.querySelector('.status')?.textContent).toBe('The library is unavailable.');
    expect(docs.getAttribute('aria-describedby')).toContain('-status');
    expect(events).toHaveLength(1);
    await press(el, docs, 'ArrowRight');
    expect(events).toHaveLength(2);
    expect(events.at(-1)).toEqual({ key: 'docs', expanded: true, loadChildren: true });
    expect(byKey(el, 'docs').getAttribute('aria-expanded')).toBe('true');
  });

  it('moves with arrows, Home, End, and Left to parent', async () => {
    const el = await mount();
    await press(el, byKey(el, 'site'), 'ArrowDown');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-key')).toBe('docs');
    await press(el, byKey(el, 'docs'), 'ArrowLeft');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-key')).toBe('site');
    await press(el, byKey(el, 'site'), 'End');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-key')).toBe('projects');
    await press(el, byKey(el, 'projects'), 'Home');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-key')).toBe('site');
    await press(el, byKey(el, 'site'), 'ArrowLeft');
    expect(byKey(el, 'site').getAttribute('aria-expanded')).toBe('false');
    expect(items(el)).toHaveLength(2);
  });

  it('shows supplied children once opened and asks only when none are known', async () => {
    const el = await mount({ expandedKeys: [] });
    const events: unknown[] = [];
    el.addEventListener('aui-tree-view-expand-changed', (event) => events.push((event as CustomEvent).detail));
    await press(el, byKey(el, 'site'), 'ArrowRight');
    expect(events).toEqual([{ key: 'site', expanded: true, loadChildren: false }]);
    expect(items(el).map((item) => item.dataset.key)).toEqual(['site', 'docs', 'archive', 'projects']);
  });

  it('jumps by type-ahead', async () => {
    const el = await mount();
    await press(el, byKey(el, 'site'), 'p');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-key')).toBe('projects');
  });

  it('selects one node in single mode and refuses disabled nodes, saying why', async () => {
    const el = await mount();
    const events: unknown[] = [];
    el.addEventListener('aui-tree-view-selection-changed', (event) => events.push((event as CustomEvent).detail));
    byKey(el, 'docs').click();
    byKey(el, 'projects').click();
    await el.updateComplete;
    expect(events).toEqual([{ key: 'docs', selectedKeys: ['docs'] }, { key: 'projects', selectedKeys: ['projects'] }]);
    expect(byKey(el, 'projects').getAttribute('aria-selected')).toBe('true');
    expect(byKey(el, 'docs').getAttribute('aria-selected')).toBe('false');

    const archive = byKey(el, 'archive');
    archive.click();
    expect(events).toHaveLength(2);
    expect(archive.getAttribute('aria-disabled')).toBe('true');
    expect(archive.querySelector('.reason')?.textContent).toBe('Read only');
    expect(archive.getAttribute('aria-describedby')).toContain('-reason');
  });

  it('toggles several nodes in multiple mode with Space and Shift+Arrow', async () => {
    const el = await mount({ selectionMode: 'multiple' });
    expect(el.shadowRoot!.querySelector('[role="tree"]')?.getAttribute('aria-multiselectable')).toBe('true');
    await press(el, byKey(el, 'site'), ' ');
    await press(el, byKey(el, 'site'), 'ArrowDown', { shiftKey: true });
    expect(items(el).filter((item) => item.getAttribute('aria-selected') === 'true').map((item) => item.dataset.key)).toEqual(['site', 'docs']);
    await press(el, byKey(el, 'site'), ' ');
    expect(byKey(el, 'site').getAttribute('aria-selected')).toBe('false');
  });

  it('refuses expand and select unless ready and enabled', async () => {
    for (const props of [{ disabled: true }, { state: 'streaming' }, { state: 'offline' }] as const) {
      const el = await mount(props as Partial<TreeView>);
      const events: Event[] = [];
      el.addEventListener('aui-tree-view-selection-changed', (event) => events.push(event));
      el.addEventListener('aui-tree-view-expand-changed', (event) => events.push(event));
      byKey(el, 'projects').click();
      await press(el, byKey(el, 'projects'), 'ArrowRight');
      expect(events).toHaveLength(0);
      el.remove();
    }
  });

  it('uses honest empty and error fallbacks', async () => {
    expect((await mount({ nodes: [] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    expect((await mount({ nodes: [{ key: 'a', label: 'A' }, { key: 'a', label: 'B' }] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ nodes: [{ key: 'a', label: 'A', parentKey: 'missing' }] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ nodes: [{ key: 'a', label: 'A', parentKey: 'b' }, { key: 'b', label: 'B', parentKey: 'a' }] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ label: '' })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('keeps received nodes readable while offline', async () => {
    const el = await mount({ state: 'offline' });
    expect(items(el)).toHaveLength(4);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });
});

describe('TreeView catalog entry', () => {
  it('declares states, described props, events, and parts', () => {
    for (const state of REQUIRED_STATES) expect(TreeViewEntry.states[state]).toBeDefined();
    for (const schema of Object.values(TreeViewEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(TreeViewEntry.events.Expand?.browserName).toBe('aui-tree-view-expand-changed');
    expect(TreeViewEntry.parts).toContain('item');
  });
});
