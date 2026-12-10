/**
 * Runtime integration is excluded from the package project for the same reason
 * as the other real-catalog checks: the test loader lives in tools and already
 * references this package. Vitest still executes this against every registered
 * component, while the package build remains acyclic.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { render } from 'lit';
import { CATALOG_ID, getCatalog, resetCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from '../../../tools/guards/load-real-components.js';
import { toA2UICatalog } from './catalog.js';
import { samplePayload } from './payload.js';
import { createA2UIRuntime } from './runtime.js';

const createKey = ['create', 'Surface'].join('');
const nodesKey = ['update', 'Components'].join('');
const catalogKey = ['catalog', 'Id'].join('');

beforeAll(async () => {
  resetCatalog();
  await loadRealCatalog();
});

describe('the real component catalog through the declarative runtime', () => {
  it('TextInput validates native metadata and routes distinct live/commit/cancel details through the host action', async () => {
    const received: unknown[] = [];
    const runtime = createA2UIRuntime({
      catalog: toA2UICatalog(getCatalog()),
      actions: { edit: (envelope) => { received.push(envelope); } },
    });
    expect(runtime.apply({ version: 'v0.9', [createKey]: { surfaceId: 'text-edit', [catalogKey]: CATALOG_ID } }).ok).toBe(true);
    const component = {
      id: 'root', component: 'TextInput', value: 'Original', label: 'Trail name', state: 'ready',
      inputId: 'trail-name', describedBy: 'rename-help', autocomplete: 'off', spellcheck: false,
      action: { event: { name: 'edit' } },
    };
    expect(runtime.apply({ version: 'v0.9', [nodesKey]: { surfaceId: 'text-edit', components: [component] } }).ok).toBe(true);
    const host = document.createElement('div');
    document.body.append(host);
    render(runtime.renderSurface('text-edit'), host);
    const element = host.querySelector('aui-text-input') as HTMLElement & { updateComplete: Promise<unknown> };
    await element.updateComplete;
    const input = element.shadowRoot!.querySelector('input')!;
    expect(input.id).toBe('trail-name');
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.spellcheck).toBe(false);
    input.value = 'Draft';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await Promise.resolve();
    expect(received).toMatchObject([
      { action: { name: 'edit', context: { event: { value: 'Draft' } } } },
      { action: { name: 'edit', context: { event: { value: 'Draft', reason: 'enter' } } } },
      { action: { name: 'edit', context: { event: { value: 'Draft', reason: 'escape' } } } },
    ]);
    const invalid = runtime.apply({ version: 'v0.9', [nodesKey]: { surfaceId: 'text-edit', components: [{ ...component, inputId: 'bad id' }] } });
    expect(invalid.ok).toBe(false);
    host.remove();
  });

  it('accepts every registered component through the explicit catalog map', () => {
    const entries = getCatalog();
    const definitions = toA2UICatalog(entries);
    expect(entries.length).toBeGreaterThanOrEqual(5);

    const failures: string[] = [];
    for (const entry of entries) {
      const runtime = createA2UIRuntime({ catalog: definitions });
      const created = runtime.apply({
        version: 'v0.9',
        [createKey]: { surfaceId: 'surface', [catalogKey]: CATALOG_ID },
      });
      const updated = runtime.apply({
        version: 'v0.9',
        [nodesKey]: {
          surfaceId: 'surface',
          components: [
            { id: 'root', component: entry.name, ...samplePayload(entry.props) },
          ],
        },
      });
      if (!created.ok || !updated.ok) {
        failures.push(`${entry.name}: ${runtime.getErrors().map((error) => error.message).join('; ')}`);
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });
});

describe('graceful degradation against the real catalog', () => {
  it('substitutes the real HonestState for an unregistered component when the host opts in', () => {
    const definitions = toA2UICatalog(getCatalog());
    const runtime = createA2UIRuntime({
      catalog: definitions,
      onUnknownComponent: 'text-fallback',
    });
    expect(
      runtime.apply({
        version: 'v0.9',
        [createKey]: { surfaceId: 'surface', [catalogKey]: CATALOG_ID },
      }).ok,
    ).toBe(true);

    const result = runtime.apply({
      version: 'v0.9',
      [nodesKey]: {
        surfaceId: 'surface',
        components: [
          {
            id: 'root',
            component: 'ExperimentalChart',
            caption: '<b>Revenue</b>',
            series: { path: '/points' },
          },
        ],
      },
    });

    expect(result.ok).toBe(true);
    const surface = result.snapshot.surfaces[0]!;
    expect(surface.nodes).toMatchObject([
      {
        id: 'root',
        type: 'HonestState',
        fallbackFor: 'ExperimentalChart',
        props: { status: 'unavailable', state: 'ready' },
      },
    ]);
    expect(surface.nodes[0]?.props.unavailableCopy).toContain('caption: <b>Revenue</b>');
    expect(surface.errors).toMatchObject([
      { code: 'INVALID_COMPONENT', path: '/components/root/component' },
    ]);
    expect(runtime.renderSurface('surface')).toBeDefined();
  });
});
