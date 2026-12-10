/**
 * Excluded from packages/a2ui's tsconfig `include` (see its `exclude`), because
 * it imports from `tools/`, and `tools` already references this package — the
 * reverse edge would make the project graph cyclic. Vitest resolves it at
 * runtime; `tsc -b` never sees it. The trade-off is that this file is not
 * typechecked, which is why its assertions stay simple and value-based.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { CATALOG_ID, getCatalog, resetCatalog } from '@ahling_dev/agent-ui-core';
import { render as renderLit } from '../../core/node_modules/lit/index.js';
import { loadRealCatalog } from '../../../tools/guards/load-real-components.js';
import { filterA2UIEligible, toA2UICatalog, toA2UICatalogDefinition } from './catalog.js';
import { createA2UIRuntime } from './runtime.js';

const createKey = ['create', 'Surface'].join('');
const nodesKey = ['update', 'Components'].join('');
const catalogKey = ['catalog', 'Id'].join('');

beforeAll(async () => {
  resetCatalog();
  await loadRealCatalog();
});

describe('the real catalog, through the A2UI adapter', () => {
  it('sees every component that is actually registered', () => {
    const names = Object.keys(toA2UICatalog(getCatalog())).sort();
    // Not a hardcoded list of five: this asserts the adapter loses nothing,
    // and keeps passing as the catalog grows. A fixed list would have to be
    // edited on every addition, which is the per-component opt-in spec §10
    // exists to avoid.
    expect(names).toEqual(getCatalog().map((e) => e.name).sort());
    expect(names.length).toBeGreaterThanOrEqual(5);
  });

  it('gives every entry a callable renderer', () => {
    for (const [name, definition] of Object.entries(toA2UICatalog(getCatalog()))) {
      expect(typeof definition.render, name).toBe('function');
    }
  });

  it('gives every entry a described props schema', () => {
    for (const [name, definition] of Object.entries(toA2UICatalog(getCatalog()))) {
      for (const [prop, schema] of Object.entries(definition.props.shape)) {
        expect(schema.description, `${name}.${prop}`).toBeTruthy();
      }
    }
  });

  it('gives every entry a non-empty description — it is prompt surface', () => {
    for (const [name, definition] of Object.entries(toA2UICatalog(getCatalog()))) {
      expect(definition.description.trim().length, name).toBeGreaterThan(0);
    }
  });

  it('passes children through as the callback A2UI supplies, not as a prop', () => {
    // The part of A2UI's contract that is easiest to get wrong: children
    // arrive as a `children(id)` callback, referenced by ID, and are never
    // inlined as a prop. The real subject here is SurfaceShellEntry.render
    // (packages/core/src/components/surface-shell/surface-shell.ts) -- that
    // is the only place the `children(id)` contract can regress, so this
    // test exercises it as actually registered rather than a stand-in.
    const surface = getCatalog().find((e) => e.name === 'SurfaceShell');
    expect(surface, 'SurfaceShell is not registered').toBeDefined();
    const definition = toA2UICatalogDefinition(surface!);
    const seen: string[] = [];
    definition.render({
      props: { state: 'ready', displayMode: 'inline' },
      children: (id) => {
        seen.push(id);
        return null;
      },
    });
    expect(seen).toEqual(['children']);
  });

  it('applies resolved accessibility and theme at the real rendered host root', () => {
    const runtime = createA2UIRuntime({ catalog: toA2UICatalog(getCatalog()) });
    expect(
      runtime.apply({
        version: 'v0.9',
        [createKey]: {
          surfaceId: 'real-button',
          [catalogKey]: CATALOG_ID,
          theme: { density: 'compact', mode: 'dark' },
        },
      }).ok,
    ).toBe(true);
    expect(
      runtime.apply({
        version: 'v0.9',
        [nodesKey]: {
          surfaceId: 'real-button',
          components: [
            {
              id: 'root',
              component: 'Button',
              label: 'Save',
              state: 'ready',
              accessibility: {
                label: 'Save profile',
                description: 'Stores the current profile',
              },
            },
          ],
        },
      }).ok,
    ).toBe(true);

    const container = document.createElement('div');
    renderLit(runtime.renderSurface('real-button'), container);
    const root = container.querySelector('[data-a2ui-root]');
    expect(root).not.toBeNull();
    expect(root?.getAttribute('data-a2ui-surface')).toBe('real-button');
    expect(root?.getAttribute('data-a2ui-component')).toBe('root');
    expect(root?.getAttribute('data-a2ui-theme')).toBe('{"density":"compact","mode":"dark"}');
    expect(root?.getAttribute('aria-label')).toBe('Save profile');
    expect(root?.getAttribute('aria-description')).toBe('Stores the current profile');
    expect(root?.querySelector('aui-button')).not.toBeNull();
  });

  it('lets the host delegate live regions without exposing that ownership choice as model props', async () => {
    const factGrid = getCatalog().find((entry) => entry.name === 'FactGrid');
    expect(factGrid).toBeDefined();
    expect(factGrid?.props.shape['liveRegionMode']).toBeUndefined();
    expect(factGrid?.elementProperties).toContainEqual(expect.objectContaining({
      name: 'liveRegionMode',
      kind: 'string',
    }));

    const runtime = createA2UIRuntime({
      catalog: toA2UICatalog(getCatalog()),
      liveRegionOwnership: 'host',
    });
    runtime.apply({
      version: 'v0.9',
      [createKey]: { surfaceId: 'delegated-facts', [catalogKey]: CATALOG_ID },
    });
    expect(runtime.apply({
      version: 'v0.9',
      [nodesKey]: {
        surfaceId: 'delegated-facts',
        components: [{
          id: 'root',
          component: 'FactGrid',
          label: 'Run details',
          facts: [{ id: 'stage', term: 'Stage', value: 'Complete' }],
          state: 'ready',
        }],
      },
    }).ok).toBe(true);

    const container = document.createElement('div');
    renderLit(runtime.renderSurface('delegated-facts'), container);
    const root = container.querySelector('[data-a2ui-root]');
    expect(root?.getAttribute('data-aui-live-region-owner')).toBe('host');
    expect(root?.querySelector('aui-fact-grid')).not.toBeNull();
  });

  it('forwards bounded Button semantics but rejects controlled SVG markup', async () => {
    const runtime = createA2UIRuntime({ catalog: toA2UICatalog(getCatalog()) });
    runtime.apply({
      version: 'v0.9',
      [createKey]: { surfaceId: 'rich-button', [catalogKey]: CATALOG_ID },
    });
    const accepted = runtime.apply({
      version: 'v0.9',
      [nodesKey]: {
        surfaceId: 'rich-button',
        components: [{
          id: 'root',
          component: 'Button',
          label: 'Open report',
          accessibleLabel: 'Open the quarterly report',
          pressed: false,
          expanded: true,
          controls: 'quarterly-report-panel',
          opensInBrowser: true,
          state: 'ready',
        }],
      },
    });
    expect(accepted.ok).toBe(true);
    const container = document.createElement('div');
    document.body.append(container);
    renderLit(runtime.renderSurface('rich-button'), container);
    const component = container.querySelector('aui-button');
    await component?.updateComplete;
    const button = component?.shadowRoot?.querySelector('button');
    expect(button?.getAttribute('aria-label')).toBe('Open the quarterly report');
    expect(button?.getAttribute('aria-pressed')).toBe('false');
    expect(button?.getAttribute('aria-expanded')).toBe('true');
    expect(button?.getAttribute('aria-controls')).toBe('quarterly-report-panel');

    const rejected = runtime.apply({
      version: 'v0.9',
      [nodesKey]: {
        surfaceId: 'rich-button',
        components: [{
          id: 'root',
          component: 'Button',
          label: 'Open report',
          iconSvg: '<svg onload="alert(1)"></svg>',
          state: 'ready',
        }],
      },
    });
    expect(rejected.ok).toBe(false);
    expect(!rejected.ok && rejected.errors[0]?.message).toContain('unknown prop iconSvg');
  });

  it('accepts structured RadioGroup visuals and keeps labels as native radio names', async () => {
    const runtime = createA2UIRuntime({ catalog: toA2UICatalog(getCatalog()) });
    runtime.apply({
      version: 'v0.9',
      [createKey]: { surfaceId: 'rich-radios', [catalogKey]: CATALOG_ID },
    });
    const result = runtime.apply({
      version: 'v0.9',
      [nodesKey]: {
        surfaceId: 'rich-radios',
        components: [{
          id: 'root',
          component: 'RadioGroup',
          name: 'reading-style',
          label: 'Choose a reading style',
          options: [
            { value: 'large', label: 'Large text', visual: { kind: 'text', text: 'Aa', scale: 'xl', font: 'humanist' } },
            { value: 'ocean', label: 'Deep water', visual: { kind: 'swatch', colors: [
              { red: 13, green: 111, blue: 106 },
              { red: 250, green: 246, blue: 239 },
            ] } },
          ],
          value: 'large',
          state: 'ready',
        }],
      },
    });
    expect(result.ok).toBe(true);
    const container = document.createElement('div');
    document.body.append(container);
    renderLit(runtime.renderSurface('rich-radios'), container);
    const component = container.querySelector('aui-radio-group');
    await component?.updateComplete;
    expect([...component!.shadowRoot!.querySelectorAll('input')].map((radio) => radio.getAttribute('aria-label'))).toEqual(['Large text', 'Deep water']);
    expect(component?.shadowRoot?.querySelectorAll('[part=visual]')).toHaveLength(2);
  });

  it('keeps tool payloads private when model-authored props try to reveal them', async () => {
    const runtime = createA2UIRuntime({ catalog: toA2UICatalog(getCatalog()) });
    runtime.apply({
      version: 'v0.9',
      [createKey]: { surfaceId: 'private-tool', [catalogKey]: CATALOG_ID },
    });
    const rejected = runtime.apply({
      version: 'v0.9',
      [nodesKey]: {
        surfaceId: 'private-tool',
        components: [
          {
            id: 'root',
            component: 'ToolCallCard',
            toolName: 'read_secret',
            phase: 'running',
            input: { token: 'private' },
            state: 'ready',
            showPayloads: true,
          },
        ],
      },
    });
    expect(rejected.ok).toBe(false);
    expect(!rejected.ok && rejected.errors[0]?.message).toContain('unknown prop showPayloads');

    expect(
      runtime.apply({
        version: 'v0.9',
        [nodesKey]: {
          surfaceId: 'private-tool',
          components: [
            {
              id: 'root',
              component: 'ToolCallCard',
              toolName: 'read_secret',
              phase: 'running',
              input: { token: 'private' },
              state: 'ready',
            },
          ],
        },
      }).ok,
    ).toBe(true);

    const container = document.createElement('div');
    document.body.append(container);
    renderLit(runtime.renderSurface('private-tool'), container);
    const card = container.querySelector('aui-tool-call-card');
    await card?.updateComplete;
    expect(card?.showPayloads).toBe(false);
    expect(card?.shadowRoot?.querySelector('pre')).toBeNull();
  });

  it('offers PromptComposer to A2UI while rejecting its controlled-only native selectors', () => {
    const catalog = toA2UICatalog(filterA2UIEligible(getCatalog()));
    expect(Object.keys(catalog)).toContain('PromptComposer');
    const runtime = createA2UIRuntime({ catalog });
    expect(
      runtime.apply({
        version: 'v0.9',
        [createKey]: { surfaceId: 'composer', [catalogKey]: CATALOG_ID },
      }).ok,
    ).toBe(true);
    const result = runtime.apply({
      version: 'v0.9',
      [nodesKey]: {
        surfaceId: 'composer',
        components: [
          {
            id: 'root',
            component: 'PromptComposer',
            value: '',
            state: 'ready',
            textareaTestId: 'model-input',
          },
        ],
      },
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors[0]?.message).toContain('unknown prop textareaTestId');
  });

  it('applies host ToolCallCard and DataGrid preferences after authored props', async () => {
    const runtime = createA2UIRuntime({
      catalog: toA2UICatalog(getCatalog()),
      personalizationResolver: ({ componentType }) =>
        componentType === 'ToolCallCard'
          ? { showPayloads: true, defaultExpanded: true }
          : componentType === 'DataGrid'
            ? {
                hiddenColumns: ['amount'],
                columnOrder: ['status', 'customer'],
                density: 'compact',
              }
            : undefined,
    });
    runtime.apply({
      version: 'v0.9',
      [createKey]: { surfaceId: 'personalized-tool', [catalogKey]: CATALOG_ID },
    });
    runtime.apply({
      version: 'v0.9',
      [nodesKey]: {
        surfaceId: 'personalized-tool',
        components: [
          {
            id: 'root',
            component: 'ToolCallCard',
            toolName: 'read_report',
            phase: 'running',
            input: { report: 'quarterly' },
            state: 'ready',
          },
        ],
      },
    });
    runtime.apply({
      version: 'v0.9',
      [createKey]: { surfaceId: 'personalized-grid', [catalogKey]: CATALOG_ID },
    });
    runtime.apply({
      version: 'v0.9',
      [nodesKey]: {
        surfaceId: 'personalized-grid',
        components: [
          {
            id: 'root',
            component: 'DataGrid',
            label: 'Invoices',
            columns: [
              { key: 'customer', label: 'Customer', kind: 'text' },
              { key: 'amount', label: 'Amount', kind: 'number' },
              { key: 'status', label: 'Status', kind: 'text' },
            ],
            rows: [{ customer: 'Northwind', amount: 12, status: 'Open' }],
            state: 'ready',
          },
        ],
      },
    });

    const toolContainer = document.createElement('div');
    document.body.append(toolContainer);
    renderLit(runtime.renderSurface('personalized-tool'), toolContainer);
    const card = toolContainer.querySelector('aui-tool-call-card');
    await card?.updateComplete;
    expect(card?.showPayloads).toBe(true);
    expect(card?.defaultExpanded).toBe(true);
    expect(card?.shadowRoot?.querySelector('pre')?.textContent).toContain('quarterly');

    const gridContainer = document.createElement('div');
    document.body.append(gridContainer);
    renderLit(runtime.renderSurface('personalized-grid'), gridContainer);
    const grid = gridContainer.querySelector('aui-data-grid');
    await grid?.updateComplete;
    expect(grid?.hiddenColumns).toEqual(['amount']);
    expect(grid?.columnOrder).toEqual(['status', 'customer']);
    expect(grid?.density).toBe('compact');
    expect(
      [...(grid?.shadowRoot?.querySelectorAll('th .head') ?? [])].map((cell) =>
        cell.textContent?.replace(/[▲▼]/gu, '').trim(),
      ),
    ).toEqual(['Status', 'Customer']);
  });
});
