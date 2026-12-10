// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './attachment-chip.js';
import { AttachmentChipEntry, type AttachmentChip, type AttachmentKind } from './attachment-chip.js';

async function mount(props: Partial<AttachmentChip> = {}): Promise<AttachmentChip> {
  const el = document.createElement('aui-attachment-chip') as AttachmentChip;
  Object.assign(el, { itemKey: 'a1', name: 'brief.pdf', kind: 'document' as AttachmentKind, sizeBytes: 1024, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('AttachmentChip', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('declares all five states plus ready', () => {
    for (const state of REQUIRED_STATES) {
      expect(AttachmentChipEntry.states[state]).toBeDefined();
    }
    expect(AttachmentChipEntry.states.ready).toBeDefined();
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(AttachmentChipEntry.props.shape)) {
      expect((schema as { description?: string }).description).toBeTruthy();
    }
  });

  it('declares an explicit personalization decision', () => {
    expect(AttachmentChipEntry.personalization).toBeNull();
  });

  it('renders a null size distinctly from a zero size', async () => {
    const unknown = await mount({ sizeBytes: null });
    const known = await mount({ sizeBytes: 0 });
    const unknownMeta = unknown.shadowRoot?.querySelector('.meta')?.textContent ?? '';
    const knownMeta = known.shadowRoot?.querySelector('.meta')?.textContent ?? '';
    expect(unknownMeta).toContain('Size unknown');
    expect(knownMeta).not.toContain('Size unknown');
    expect(knownMeta).toContain('0 B');
    expect(unknownMeta).not.toBe(knownMeta);
  });

  it('renders kind "unknown" distinctly from every known kind, including its glyph', async () => {
    const unknown = await mount({ kind: 'unknown' });
    const document_ = await mount({ kind: 'document' });
    const unknownGlyph = unknown.shadowRoot?.querySelector('.glyph')?.textContent;
    const documentGlyph = document_.shadowRoot?.querySelector('.glyph')?.textContent;
    expect(unknownGlyph).toBe('?');
    expect(documentGlyph).not.toBe('?');
    expect(unknown.shadowRoot?.querySelector('.meta')?.textContent).toContain('Unknown file type');
    expect(document_.shadowRoot?.querySelector('.meta')?.textContent).toContain('Document');
  });

  it('falls back to "unknown" for a kind outside the closed vocabulary rather than mislabeling it', async () => {
    const el = await mount({ kind: 'not-a-real-kind' as AttachmentKind });
    expect(el.shadowRoot?.querySelector('.glyph')?.textContent).toBe('?');
  });

  it('omits the remove control unless the host marks the file removable', async () => {
    const notRemovable = await mount({ removable: false });
    const removable = await mount({ removable: true });
    expect(notRemovable.shadowRoot?.querySelector('[part="remove-button"]')).toBeNull();
    expect(removable.shadowRoot?.querySelector('[part="remove-button"]')).not.toBeNull();
  });

  it('requests removal with the opaque item key and never removes itself', async () => {
    const el = await mount({ itemKey: 'attach-42', removable: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-attachment-remove-requested', (event) => seen.push((event as CustomEvent).detail));
    el.shadowRoot?.querySelector<HTMLButtonElement>('[part="remove-button"]')?.click();
    expect(seen).toEqual([{ itemKey: 'attach-42' }]);
    // The element is still in the document and still ready; it never acts on its own request.
    expect(el.isConnected).toBe(true);
    expect(el.shadowRoot?.querySelector('[part="remove-button"]')).not.toBeNull();
  });

  it('omits recovery and copy controls when their labels are empty, and requests them by opaque key when present', async () => {
    const bare = await mount({ recoveryLabel: '', copyLabel: '' });
    expect(bare.shadowRoot?.querySelector('[part="recovery-button"]')).toBeNull();
    expect(bare.shadowRoot?.querySelector('[part="copy-button"]')).toBeNull();

    const el = await mount({ itemKey: 'attach-9', recoveryLabel: 'Check again', copyLabel: 'Keep both' });
    const recoverSeen: unknown[] = [];
    const copySeen: unknown[] = [];
    el.addEventListener('aui-attachment-recover-requested', (event) => recoverSeen.push((event as CustomEvent).detail));
    el.addEventListener('aui-attachment-store-copy-requested', (event) => copySeen.push((event as CustomEvent).detail));
    el.shadowRoot?.querySelector<HTMLButtonElement>('[part="recovery-button"]')?.click();
    el.shadowRoot?.querySelector<HTMLButtonElement>('[part="copy-button"]')?.click();
    expect(recoverSeen).toEqual([{ itemKey: 'attach-9' }]);
    expect(copySeen).toEqual([{ itemKey: 'attach-9' }]);
  });

  it('renders an error state when the name is blank rather than an unlabelled chip', async () => {
    const el = await mount({ name: '' });
    expect(el.shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('error');
  });

  it('keeps the chip visible while offline, with its controls disabled and inert to clicks', async () => {
    const el = await mount({ state: 'offline', removable: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-attachment-remove-requested', (event) => seen.push((event as CustomEvent).detail));
    // offline's own copy claims to show "the last known attachment state" —
    // the chip must actually still be there, not just the warning about it.
    expect(el.shadowRoot?.querySelector('.name')?.textContent).toBe('brief.pdf');
    const removeButton = el.shadowRoot?.querySelector<HTMLButtonElement>('[part="remove-button"]');
    expect(removeButton?.disabled).toBe(true);
    removeButton?.click();
    expect(seen).toEqual([]);
  });

  it('reserves the ready box while loading: the ready content stays in flow, inert, under the state block', async () => {
    const el = await mount({ state: 'loading' });
    const keep = el.shadowRoot?.querySelector('.state-keep');
    expect(keep).not.toBeNull();
    expect(keep?.getAttribute('data-kind')).toBe('loading');
    const kept = el.shadowRoot?.querySelector('.state-keep-content');
    expect(kept?.hasAttribute('inert')).toBe(true);
    expect(kept?.querySelector('.name')?.textContent).toBe('brief.pdf');
  });
});
