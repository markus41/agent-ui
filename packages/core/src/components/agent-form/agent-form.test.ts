import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './agent-form.js';
import { AgentFormEntry, type AgentForm } from './agent-form.js';

async function mount(props: Partial<AgentForm> = {}): Promise<AgentForm> {
  const el = document.createElement('aui-agent-form') as AgentForm;
  Object.assign(el, { label: 'Approve handoff', showCancel: true, ...props });
  const input = document.createElement('input');
  input.name = 'owner';
  input.value = 'Morgan';
  el.append(input);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('AgentForm element', () => {
  beforeEach(() => {
    clearLocaleContext(document);
    document.body.innerHTML = '';
  });

  it('localizes built-in form copy while preserving custom control labels and host errors', async () => {
    const defaults = await mount({ validationErrors: ['Choose an owner.'] });
    setLocaleContext(document, {
      locale: 'es-MX',
      messages: ({ id, defaultMessage }) => ({
        'agentForm.validationTitle': 'Revisa la información resaltada',
        'agentForm.submit': 'Enviar',
        'agentForm.cancel': 'Cancelar',
        'agentForm.submitting': 'Enviando…',
        'agentForm.state.streaming.title': 'El formulario se está preparando',
        'agentForm.state.streaming.detail': 'Los campos todavía pueden cambiar.',
      })[id] ?? defaultMessage,
    });
    await defaults.updateComplete;

    expect(defaults.shadowRoot?.querySelector('.validation-title')?.textContent).toBe('Revisa la información resaltada');
    expect(defaults.shadowRoot?.querySelector('.submit')?.textContent?.trim()).toBe('Enviar');
    expect(defaults.shadowRoot?.querySelector('.cancel')?.textContent?.trim()).toBe('Cancelar');
    expect(defaults.shadowRoot?.querySelector('.validation li')?.textContent).toBe('Choose an owner.');

    const custom = await mount({ submitLabel: 'Request approval', cancelLabel: 'Keep editing', submitting: true });
    expect(custom.shadowRoot?.querySelector('.submit')?.textContent?.trim()).toBe('Enviando…');
    expect(custom.shadowRoot?.querySelector('.cancel')?.textContent?.trim()).toBe('Keep editing');
    custom.submitting = false;
    await custom.updateComplete;
    expect(custom.shadowRoot?.querySelector('.submit')?.textContent?.trim()).toBe('Request approval');

    const transient = await mount({ state: 'streaming' });
    expect(transient.shadowRoot?.querySelector('.state-title')?.textContent).toBe('El formulario se está preparando');
    expect(transient.shadowRoot?.querySelector('.state-detail')?.textContent).toBe('Los campos todavía pueden cambiar.');
  });

  it('uses native form semantics and preserves projected controls', async () => {
    const el = await mount({ description: 'Confirm the owner.' });
    const form = el.shadowRoot?.querySelector('form');
    expect(form?.getAttribute('aria-labelledby')).toBe('agent-form-label');
    expect(form?.getAttribute('aria-describedby')).toBe('agent-form-description');
    expect(el.querySelector<HTMLInputElement>('input')?.value).toBe('Morgan');
    expect(el.shadowRoot?.querySelector('slot')).not.toBeNull();
  });

  it('reports submit intent from the native submit path without mutation or side effects', async () => {
    const el = await mount();
    const requests: unknown[] = [];
    el.addEventListener('aui-agent-form-submit-requested', (event) => requests.push((event as CustomEvent).detail));
    const form = el.shadowRoot?.querySelector<HTMLFormElement>('form');
    const event = new SubmitEvent('submit', { bubbles: true, cancelable: true });
    form?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(requests).toEqual([{ intent: 'submit' }]);
    expect(el.querySelector<HTMLInputElement>('input')?.value).toBe('Morgan');
  });

  it('shows every host validation message and gates submission', async () => {
    const el = await mount({ validationErrors: ['Choose an owner.', 'Add handoff context.'] });
    const summary = el.shadowRoot?.querySelector('.validation');
    const submit = el.shadowRoot?.querySelector<HTMLButtonElement>('.submit');
    expect(summary?.getAttribute('role')).toBe('alert');
    expect(summary?.textContent).toContain('Choose an owner.');
    expect(summary?.textContent).toContain('Add handoff context.');
    expect(submit?.disabled).toBe(true);
    expect(submit?.getAttribute('aria-describedby')).toBe('agent-form-errors');
  });

  it('prevents duplicate submission while the host is submitting', async () => {
    const el = await mount({ submitting: true, submitLabel: 'Request approval' });
    const form = el.shadowRoot?.querySelector<HTMLFormElement>('form');
    const fields = el.shadowRoot?.querySelector<HTMLElement>('.fields');
    const submit = el.shadowRoot?.querySelector<HTMLButtonElement>('.submit');
    const requests: unknown[] = [];
    el.addEventListener('aui-agent-form-submit-requested', (event) => requests.push(event));
    form?.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
    expect(form?.getAttribute('aria-busy')).toBe('true');
    expect(fields?.hasAttribute('inert')).toBe(true);
    expect(fields?.getAttribute('aria-disabled')).toBe('true');
    expect(submit?.disabled).toBe(true);
    expect(submit?.textContent).toContain('Submitting');
    expect(requests).toHaveLength(0);

    el.submitting = false;
    await el.updateComplete;
    expect(fields?.hasAttribute('inert')).toBe(false);
    expect(fields?.hasAttribute('aria-disabled')).toBe(false);
  });

  it('reports cancel intent without hiding or resetting the form', async () => {
    const el = await mount();
    const requests: unknown[] = [];
    el.addEventListener('aui-agent-form-cancel-requested', (event) => requests.push((event as CustomEvent).detail));
    el.shadowRoot?.querySelector<HTMLButtonElement>('.cancel')?.click();
    expect(requests).toEqual([{ intent: 'cancel' }]);
    expect(el.isConnected).toBe(true);
    expect(el.querySelector<HTMLInputElement>('input')?.value).toBe('Morgan');
  });

  it('retains known fields without enabling actions during loading, streaming, and offline', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
      expect(el.shadowRoot?.querySelector('.fields')?.hasAttribute('inert')).toBe(true);
      expect(el.shadowRoot?.querySelector('slot')).not.toBeNull();
      expect([...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')].every((button) => button.disabled)).toBe(true);
    }
  });

  it('fails safely for malformed authoring data', async () => {
    const missingLabel = await mount({ label: '' });
    expect(missingLabel.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const blankError = await mount({ validationErrors: [''] });
    expect(blankError.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('AgentForm catalog entry', () => {
  it('declares all states, props, projection, and controlled request events', () => {
    for (const state of REQUIRED_STATES) expect(AgentFormEntry.states[state]).toBeDefined();
    for (const schema of Object.values(AgentFormEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(AgentFormEntry.acceptsChildren).toBe(true);
    expect(AgentFormEntry.events.SubmitRequested?.browserName).toBe('aui-agent-form-submit-requested');
    expect(AgentFormEntry.events.CancelRequested?.browserName).toBe('aui-agent-form-cancel-requested');
  });

  it('keeps its host adaptation surface deliberate', () => {
    expect([...AgentFormEntry.parts].sort()).toEqual([
      'actions',
      'cancel',
      'description',
      'fields',
      'heading',
      'label',
      'root',
      'state',
      'state-action',
      'state-glyph',
      'submit',
      'validation',
    ]);
  });
});


describe('AgentForm state design', () => {
  beforeEach(() => {
    clearLocaleContext(document);
    document.body.innerHTML = '';
  });

  it('draws the form name over its two controls while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelector('.sk-line')).not.toBeNull();
    expect(skeleton?.querySelectorAll('.sk-row > .sk-line')).toHaveLength(2);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the projected fields on screen, inert, with the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    const fields = el.shadowRoot?.querySelector<HTMLElement>('.fields');
    expect(fields?.hasAttribute('inert')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state-notice .state-dots')).not.toBeNull();
  });

  it('marks the form stale under offline without enabling submit', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector<HTMLButtonElement>('.submit')?.disabled).toBe(true);
    expect(el.shadowRoot?.querySelector('.state-notice .state-stale:not([hidden])')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('replaces the form in the %s state', async (state) => {
    const el = await mount({ state });
    expect(el.shadowRoot?.querySelector('form')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state [part~="state-glyph"]')).not.toBeNull();
  });
});
