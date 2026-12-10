import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from 'vitest';
// Deliberately the BARE specifier, exactly as the components import it. Under
// Vitest that resolves through the package's exports map to `dist/index.js`,
// which is the one module instance every component shares at run time (the
// build externalizes it out of each component bundle). Importing
// `./dev-warnings.js` here instead would give this file a SECOND copy of `let
// enabled` — every assertion below would pass against a switch no component is
// reading, which is the failure mode this file exists to prevent.
import {
  DEV_WARNING_PREFIX,
  disableDevWarnings,
  enableDevWarnings,
  warnDev,
} from '@ahling_dev/agent-ui-core';
import './components/action-card/action-card.js';
import './components/button/button.js';
import './components/capability-checklist/capability-checklist.js';
import './components/dialog/dialog.js';
import './components/drawer/drawer.js';
import './components/select/select.js';

/**
 * Mount an element and let the deferred checks run.
 *
 * The checks are queued a microtask past the update on purpose (see
 * `surface-element.ts`), so awaiting `updateComplete` alone is not enough to
 * observe them.
 */
async function mount<T extends HTMLElement>(tag: string, props: Record<string, unknown> = {}): Promise<T> {
  const el = document.createElement(tag) as T;
  Object.assign(el, props);
  document.body.append(el);
  await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  await Promise.resolve();
  return el;
}

function messages(warn: MockInstance): string[] {
  return warn.mock.calls.map((call) => String(call[0]));
}

describe('development warnings', () => {
  let warn: MockInstance;

  beforeEach(() => {
    document.body.innerHTML = '';
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    disableDevWarnings();
    warn.mockRestore();
  });

  it('is off until it is switched on, so no harness pays for it by accident', async () => {
    // The a11y sweep and the visual suite mount every entry in every state and
    // neither enables this. A default of "on" would flood both with warnings
    // about the deliberately incomplete payloads those gates exist to render.
    await mount('aui-select', { state: 'ready', options: [] });
    expect(warn).not.toHaveBeenCalled();
  });

  it('routes an enabled warning to console.warn with the tag and the code', async () => {
    enableDevWarnings();
    await mount('aui-select', { state: 'ready', options: [] });

    expect(messages(warn)).toHaveLength(1);
    expect(messages(warn)[0]).toBe(
      `[${DEV_WARNING_PREFIX}] aui-select (no-options): is ready with no options. ` +
        'Set `options` as a JavaScript property — it is an array and has no attribute. ' +
        'The empty state is rendered instead.',
    );
  });

  it('fires once per instance and code however many updates follow', async () => {
    enableDevWarnings();
    const el = await mount<HTMLElement & { size: string; updateComplete: Promise<unknown> }>(
      'aui-select',
      { state: 'ready', options: [] },
    );

    for (const size of ['sm', 'lg', 'md']) {
      el.size = size;
      await el.updateComplete;
      await Promise.resolve();
    }

    expect(messages(warn)).toHaveLength(1);
  });

  it('counts instances separately — two broken selects are two defects', async () => {
    enableDevWarnings();
    await mount('aui-select', { state: 'ready', options: [] });
    await mount('aui-select', { state: 'ready', options: [] });

    expect(messages(warn)).toHaveLength(2);
  });

  it('goes silent again when it is switched off', async () => {
    enableDevWarnings();
    await mount('aui-select', { state: 'ready', options: [] });
    expect(messages(warn)).toHaveLength(1);

    disableDevWarnings();
    await mount('aui-select', { state: 'ready', options: [] });
    expect(messages(warn)).toHaveLength(1);
  });

  it('warns on an ActionCard offering a decision with an empty actions slot', async () => {
    enableDevWarnings();
    await mount('aui-action-card', {
      state: 'ready',
      phase: 'offered',
      summary: 'Delete the staging workspace',
    });

    expect(messages(warn)).toHaveLength(1);
    expect(messages(warn)[0]).toContain('aui-action-card (missing-actions)');
  });

  it('stays quiet when the host projects its own consent controls', async () => {
    enableDevWarnings();
    const el = document.createElement('aui-action-card');
    Object.assign(el, { state: 'ready', phase: 'offered', summary: 'Delete the workspace' });
    const confirm = document.createElement('button');
    confirm.slot = 'actions';
    el.append(confirm);
    document.body.append(el);
    await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    await Promise.resolve();

    expect(warn).not.toHaveBeenCalled();
  });

  it('stays quiet on an ActionCard whose decision is already made', async () => {
    // `working`, `succeeded`, `failed` and `declined` hide the actions slot —
    // there is nothing left to decide, so nothing missing.
    enableDevWarnings();
    await mount('aui-action-card', {
      state: 'ready',
      phase: 'succeeded',
      summary: 'Deleted the staging workspace',
    });

    expect(warn).not.toHaveBeenCalled();
  });

  it('warns on an open Dialog with no accessible name', async () => {
    enableDevWarnings();
    await mount('aui-dialog', { state: 'ready', open: true, heading: '' });

    expect(messages(warn)).toHaveLength(1);
    expect(messages(warn)[0]).toContain('aui-dialog (no-accessible-name)');
  });

  it('accepts an aria-label on the host as the Dialog name', async () => {
    enableDevWarnings();
    const el = document.createElement('aui-dialog');
    el.setAttribute('aria-label', 'Rename this workspace');
    Object.assign(el, { state: 'ready', open: true, heading: '' });
    document.body.append(el);
    await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    await Promise.resolve();

    expect(warn).not.toHaveBeenCalled();
  });

  it('does not warn about a Dialog that is not open', async () => {
    enableDevWarnings();
    await mount('aui-dialog', { state: 'ready', open: false, heading: '' });

    expect(warn).not.toHaveBeenCalled();
  });

  it('warns on an open Drawer with no accessible name', async () => {
    enableDevWarnings();
    await mount('aui-drawer', { state: 'ready', open: true, heading: '' });

    expect(messages(warn)).toHaveLength(1);
    expect(messages(warn)[0]).toContain('aui-drawer (no-accessible-name)');
  });

  it('warns on a Button with neither words nor an aria-label', async () => {
    enableDevWarnings();
    await mount('aui-button', { state: 'ready', label: '   ' });

    expect(messages(warn)).toHaveLength(1);
    expect(messages(warn)[0]).toContain('aui-button (no-accessible-name)');
  });

  it('accepts an aria-label on the host as the Button name', async () => {
    enableDevWarnings();
    const el = document.createElement('aui-button');
    el.setAttribute('aria-label', 'Save');
    Object.assign(el, { state: 'ready', label: '' });
    document.body.append(el);
    await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    await Promise.resolve();

    expect(warn).not.toHaveBeenCalled();
  });

  it('stays quiet on a well-formed component', async () => {
    enableDevWarnings();
    await mount('aui-select', {
      state: 'ready',
      label: 'Workspace',
      options: [{ value: 'a', label: 'Alpha' }],
    });

    expect(warn).not.toHaveBeenCalled();
  });

  it('names a capability gap that carries no remedy, and stays quiet when every gap has one', async () => {
    enableDevWarnings();
    await mount('aui-capability-checklist', {
      state: 'ready',
      items: [
        { id: 'mail', name: 'Read mail', status: 'ready' },
        { id: 'notes', name: 'Read notes', status: 'checking' },
        { id: 'files', name: 'Open files', status: 'needs-admin', remedy: { action: 'ask', label: 'Ask your admin' } },
      ],
    });
    expect(warn).not.toHaveBeenCalled();

    await mount('aui-capability-checklist', {
      state: 'ready',
      items: [{ id: 'sites', name: 'Search sites', status: 'blocked' }],
    });
    expect(messages(warn)).toHaveLength(1);
    expect(messages(warn)[0]).toContain('aui-capability-checklist (missing-remedy)');
  });

  it('names an unrecognised state on any surface, instead of only rendering error', async () => {
    enableDevWarnings();
    await mount('aui-button', { state: 'Loading', label: 'Save' });

    expect(messages(warn)).toHaveLength(1);
    expect(messages(warn)[0]).toContain('aui-button (unknown-state)');
    expect(messages(warn)[0]).toContain('state="Loading"');
  });

  it('reports the unknown state instead of the composition check behind it', async () => {
    // An unrecognised state is the FIRST thing wrong; the composition checks
    // read props the host has not reached yet. One cause, one message.
    enableDevWarnings();
    await mount('aui-select', { state: 'Ready', options: [] });

    expect(messages(warn)).toHaveLength(1);
    expect(messages(warn)[0]).toContain('(unknown-state)');
  });

  it('does not warn about a surface in a designed non-ready state', async () => {
    enableDevWarnings();
    await mount('aui-select', { state: 'loading', options: [] });
    await mount('aui-button', { state: 'offline', label: '' });

    expect(warn).not.toHaveBeenCalled();
  });

  it('warnDev is itself a no-op while warnings are off', () => {
    // Every call site already asks `devWarningsEnabled()` first, so this is the
    // second lock on the same door — and the one a new check written without
    // that guard would rely on.
    warnDev(document.createElement('aui-badge'), 'code-a', 'never printed');
    expect(warn).not.toHaveBeenCalled();
  });

  it('warnDev deduplicates by instance and code, not by message', async () => {
    enableDevWarnings();
    const first = document.createElement('aui-badge');
    const second = document.createElement('aui-badge');

    warnDev(first, 'code-a', 'first message');
    warnDev(first, 'code-a', 'a different message under the same code');
    warnDev(first, 'code-b', 'second code on the same element');
    warnDev(second, 'code-a', 'same code on a different element');

    expect(messages(warn)).toEqual([
      `[${DEV_WARNING_PREFIX}] aui-badge (code-a): first message`,
      `[${DEV_WARNING_PREFIX}] aui-badge (code-b): second code on the same element`,
      `[${DEV_WARNING_PREFIX}] aui-badge (code-a): same code on a different element`,
    ]);
  });
});
