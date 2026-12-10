import { beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './clipboard.js';
import { ClipboardEntry, type Clipboard } from './clipboard.js';
import { setLocaleContext } from '../../localization.js';

async function mount(props: Partial<Clipboard> = {}): Promise<Clipboard> {
  const el = document.createElement('aui-clipboard') as Clipboard;
  Object.assign(el, { label: 'Install command', value: 'pnpm add @ahling_dev/agent-ui-core', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('Clipboard element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a labelled plain-text value', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.label')?.textContent).toBe('Install command');
    expect(el.shadowRoot?.querySelector('code')?.textContent).toBe('pnpm add @ahling_dev/agent-ui-core');
    expect(el.shadowRoot?.querySelector('button')?.getAttribute('aria-label')).toBe('Copy Install command');
  });

  it('renders markup-looking values as inert text', async () => {
    const el = await mount({ value: '<button>Run</button> **now**' });
    expect(el.shadowRoot?.querySelector('code')?.textContent).toBe('<button>Run</button> **now**');
    expect(el.shadowRoot?.querySelector('code button, code strong')).toBeNull();
  });

  it('requests a host copy with the exact value without writing it itself', async () => {
    const el = await mount({ value: 'line 1\nline 2' });
    const listener = vi.fn();
    el.addEventListener('aui-clipboard-copy-requested', listener);
    (el.shadowRoot?.querySelector('button') as HTMLButtonElement).click();
    expect(listener).toHaveBeenCalledOnce();
    expect((listener.mock.calls[0]![0] as CustomEvent).detail).toEqual({ value: 'line 1\nline 2' });
  });

  it('uses host-controlled copied confirmation', async () => {
    const el = await mount({ copied: true });
    expect(el.shadowRoot?.querySelector('button')?.textContent).toContain('Copied');
    expect(el.shadowRoot?.querySelector('button')?.getAttribute('aria-label')).toBe('Copy Install command again');
    expect(el.shadowRoot?.querySelector('.confirmation')?.textContent).toBe('Install command copied');
  });

  it('localizes copy chrome and interpolates the host label', async () => {
    const el = await mount({ copied: true });
    setLocaleContext(el, {
      messages: ({ id, defaultMessage, values }) => ({
        'clipboard.copy': 'Copiar',
        'clipboard.copied': 'Copiado',
        'clipboard.copyAgain.label': `Copiar ${values['label']} otra vez`,
        'clipboard.confirmation': `${values['label']} copiado`,
      })[id] ?? defaultMessage,
    });
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('button')?.getAttribute('aria-label')).toBe('Copiar Install command otra vez');
    expect(el.shadowRoot?.querySelector('button span')?.textContent).toBe('Copiado');
    expect(el.shadowRoot?.querySelector('.confirmation')?.textContent).toBe('Install command copiado');
  });

  it('does not carry a copied confirmation into a replacement value', async () => {
    const el = await mount({ copied: true });
    el.value = 'pnpm add @ahling_dev/agent-ui-a2ui';
    await el.updateComplete;

    expect(el.copied).toBe(false);
    expect(el.shadowRoot?.querySelector('button')?.textContent).toContain('Copy');
    expect(el.shadowRoot?.querySelector('.confirmation')?.textContent).toBe('');
  });

  it('preserves an explicit confirmation supplied with a replacement value', async () => {
    const el = await mount();
    el.value = 'pnpm add @ahling_dev/agent-ui-a2ui';
    el.copied = true;
    await el.updateComplete;

    expect(el.copied).toBe(true);
    expect(el.shadowRoot?.querySelector('.confirmation')?.textContent).toBe('Install command copied');
  });

  it('blocks requests when disabled', async () => {
    const el = await mount({ disabled: true });
    const listener = vi.fn();
    el.addEventListener('aui-clipboard-copy-requested', listener);
    const button = el.shadowRoot?.querySelector('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    button.click();
    expect(listener).not.toHaveBeenCalled();
  });

  it('retains known text in loading, streaming, and offline states', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('code')?.textContent).toContain('pnpm add');
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
      expect((el.shadowRoot?.querySelector('button') as HTMLButtonElement).disabled).toBe(state !== 'offline');
    }
  });

  it('marks each retained state with its own compact mark, not the same chip three times', async () => {
    const loading = await mount({ state: 'loading' });
    expect(loading.shadowRoot?.querySelector('.state .sk-line')).not.toBeNull();

    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state .state-dots')).not.toBeNull();

    const offline = await mount({ state: 'offline' });
    expect(offline.shadowRoot?.querySelector('.state .state-stale:not([hidden])')).not.toBeNull();
  });

  it('draws a field-shaped silhouette when there is no text to keep', async () => {
    // With nothing received there is no field to retain, so the full block is
    // shown — and its silhouette is the label over the boxed value.
    const el = await mount({ value: '', state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-block').length).toBe(1);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('uses honest empty and error states', async () => {
    expect((await mount({ value: '' })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    expect((await mount({ label: '' })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('adapts to its host width rather than the viewport width', async () => {
    const el = await mount();
    const style = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    expect(style).toContain('container-type: inline-size');
    expect(style).toContain('@container');
    expect(style).not.toContain('@media (max-width: 480px)');
  });
});

describe('Clipboard catalog entry', () => {
  it('declares all states and describes each prop', () => {
    for (const state of REQUIRED_STATES) expect(ClipboardEntry.states[state]).toBeDefined();
    for (const schema of Object.values(ClipboardEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('declares the host-owned copy request and rendered parts', () => {
    const copyRequested = ClipboardEntry.events.CopyRequested;
    expect(copyRequested).toBeDefined();
    expect(copyRequested?.browserName).toBe('aui-clipboard-copy-requested');
    expect([...ClipboardEntry.parts].sort()).toEqual([
      'confirmation',
      'copy',
      'field',
      'heading',
      'label',
      'root',
      'state',
      'state-action',
      'state-glyph',
      'value',
    ]);
  });

  it('has a useful code-like preview without embedding a secret', () => {
    expect(ClipboardEntry.preview?.props).toMatchObject({
      label: 'Install command',
      value: 'pnpm add @ahling_dev/agent-ui-core',
      copied: false,
      disabled: false,
    });
  });
});
