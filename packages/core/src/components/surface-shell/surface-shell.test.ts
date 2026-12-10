import { describe, it, expect, beforeEach } from 'vitest';
import { render } from 'lit';
import './surface-shell.js';
import { SurfaceShellEntry } from './surface-shell.js';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';

async function mount(attrs: Record<string, string> = {}) {
  const el = document.createElement('aui-surface-shell');
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.append(el);
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  return el;
}

describe('SurfaceShell element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('defaults to inline display mode', async () => {
    const el = await mount();
    expect(el.getAttribute('data-display-mode')).toBe('inline');
  });

  it('reflects the requested display mode onto the host element', async () => {
    const el = await mount({ 'display-mode': 'fullscreen' });
    expect(el.getAttribute('data-display-mode')).toBe('fullscreen');
  });

  it('carries brand-strength so per-surface theming can scope to it', async () => {
    const el = await mount({ 'brand-strength': 'brand-forward' });
    expect(el.getAttribute('data-brand-strength')).toBe('brand-forward');
  });

  it('defaults brand-strength to blend', async () => {
    const el = await mount();
    expect(el.getAttribute('data-brand-strength')).toBe('blend');
  });

  it('renders slotted content when ready', async () => {
    const el = await mount({ state: 'ready' });
    const slot = el.shadowRoot?.querySelector('slot');
    expect(slot).not.toBeNull();
    expect(slot?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(true);
  });

  it.each(['empty', 'error', 'offline'])(
    'renders a designed %s state instead of slotted content',
    async (state) => {
      const el = await mount({ state });
      // The slot stays mounted (see surface-shell.ts) but must be hidden so
      // any projected light-DOM content doesn't render alongside the state.
      expect(el.shadowRoot?.querySelector('slot')?.hasAttribute('hidden')).toBe(true);
      expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
      expect(el.shadowRoot?.textContent ?? '').not.toBe('');
    },
  );

  it('keeps the slot under the notice while arriving, so the box is the surface\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the slot is the spacer -- unreachable while loading, readable
    // while streaming -- and the state block lays over it out of flow.
    const loading = await mount({ state: 'loading' });
    const loadingSlot = loading.shadowRoot?.querySelector('slot');
    expect(loadingSlot?.hasAttribute('hidden')).toBe(false);
    const spacer = loadingSlot?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(loading.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);

    const streaming = await mount({ state: 'streaming' });
    const streamingSlot = streaming.shadowRoot?.querySelector('slot');
    expect(streamingSlot?.hasAttribute('hidden')).toBe(false);
    expect(streamingSlot?.closest('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved .state')).not.toBeNull();
    expect(streaming.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('streaming');
  });

  it('shows a block silhouette while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-block')).not.toBeNull();
  });

  it('never recreates the state div across a state change (persistent live region)', async () => {
    const el = await mount({ state: 'loading' });
    const first = el.shadowRoot?.querySelector('.state');
    el.setAttribute('state', 'streaming');
    await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    expect(el.shadowRoot?.querySelector('.state')).toBe(first);
  });

  it('has no explicit aria-live, relying on role\'s implicit politeness', async () => {
    const el = await mount({ state: 'error' });
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('aria-live')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('alert');
  });

  it('mentions the tool name in the loading and streaming state copy when set', async () => {
    const loading = await mount({ state: 'loading', 'tool-name': 'get_weather' });
    expect(loading.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Waiting for get_weather');

    const streaming = await mount({ state: 'streaming', 'tool-name': 'get_weather' });
    expect(streaming.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Receiving get_weather');
  });

  it('leaves the default loading/streaming copy alone when no tool name is set', async () => {
    const loading = await mount({ state: 'loading' });
    expect(loading.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Loading this surface');
  });

  it('does not let a tool name change the copy of states other than loading/streaming', async () => {
    const el = await mount({ state: 'empty', 'tool-name': 'get_weather' });
    expect(el.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Nothing to show yet');
  });

  it('reflects the tool name as data-tool, and removes it once cleared', async () => {
    const el = await mount({ 'tool-name': 'get_weather' });
    expect(el.getAttribute('data-tool')).toBe('get_weather');

    el.setAttribute('tool-name', '');
    await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    expect(el.hasAttribute('data-tool')).toBe(false);
  });

  it('replaces the built-in detail line with state-detail', async () => {
    const el = await mount({ state: 'streaming', 'state-detail': 'Reading the ledger.' });
    expect(el.shadowRoot?.querySelector('.state-detail')?.textContent).toBe('Reading the ledger.');
  });

  it('shows state-detail on a state whose designed copy carries no detail line', async () => {
    const el = await mount({ state: 'empty', 'state-detail': 'The person stopped it.' });
    expect(el.shadowRoot?.querySelector('.state-detail')?.textContent).toBe('The person stopped it.');
    expect(el.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Nothing to show yet');
  });

  it('falls back to the designed detail copy once state-detail is cleared', async () => {
    const el = await mount({ state: 'streaming', 'state-detail': 'Reading the ledger.' });
    el.setAttribute('state-detail', '');
    await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    expect(el.shadowRoot?.querySelector('.state-detail')?.textContent)
      .toBe('Partial results are shown as they arrive.');
  });

  it('keeps the live region mounted across a state-detail change', async () => {
    const el = await mount({ state: 'empty' });
    const first = el.shadowRoot?.querySelector('.state');
    el.setAttribute('state-detail', 'The person stopped it.');
    await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    expect(el.shadowRoot?.querySelector('.state')).toBe(first);
  });

  it.each(['Ready', 'bogus-state', ''])(
    'coerces an unrecognised state (%s) to error instead of throwing',
    async (state) => {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('alert');
      expect(el.shadowRoot?.textContent ?? '').not.toBe('');
    },
  );
});

describe('SurfaceShell catalog entry', () => {
  it('declares all five states with compliant copy', () => {
    for (const state of REQUIRED_STATES) expect(SurfaceShellEntry.states[state]).toBeDefined();
    expect(() => assertStateCopy(SurfaceShellEntry.states)).not.toThrow();
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(SurfaceShellEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares a personalization schema rather than opting out', () => {
    expect(SurfaceShellEntry.personalization).not.toBeNull();
  });

  it('documents the host tool-traffic events it forwards to slotted content', () => {
    expect(Object.keys(SurfaceShellEntry.events).sort()).toEqual(['ToolInput', 'ToolResult']);
    for (const [, event] of Object.entries(SurfaceShellEntry.events)) {
      expect(event.description).toBeTruthy();
      for (const [, field] of Object.entries(event.detail.shape)) {
        expect(field.description).toBeTruthy();
      }
    }
    expect(SurfaceShellEntry.events['ToolInput']?.browserName).toBe('aui-tool-input');
    expect(SurfaceShellEntry.events['ToolResult']?.browserName).toBe('aui-tool-result');
  });

  it('forwards stateDetail to the element as state-detail', () => {
    const container = document.createElement('div');
    render(
      SurfaceShellEntry.render({
        props: { state: 'empty', displayMode: 'inline', stateDetail: 'The person stopped it.' },
        children: () => null,
      }),
      container,
    );
    expect(container.querySelector('aui-surface-shell')?.getAttribute('state-detail'))
      .toBe('The person stopped it.');
  });

  it('forwards toolName to the element as tool-name', () => {
    const container = document.createElement('div');
    render(
      SurfaceShellEntry.render({
        props: { state: 'loading', displayMode: 'inline', toolName: 'get_weather' },
        children: () => null,
      }),
      container,
    );
    expect(container.querySelector('aui-surface-shell')?.getAttribute('tool-name')).toBe('get_weather');
  });
});
