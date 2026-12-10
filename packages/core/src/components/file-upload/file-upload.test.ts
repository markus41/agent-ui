// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import axe from 'axe-core';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './file-upload.js';
import { FileUpload as FileUploadClass, FileUploadEntry, type FileUpload } from './file-upload.js';

interface RequestedFile {
  readonly name: string;
  readonly size: number;
  readonly type: string;
  readonly lastModified: number;
}

async function mount(props: Partial<FileUpload> = {}): Promise<FileUpload> {
  const el = document.createElement('aui-file-upload') as FileUpload;
  Object.assign(el, { label: 'Attach evidence', help: 'PDF or PNG up to 10 MB.', accept: '.pdf,image/png', multiple: true, selectedFiles: [], ...props });
  document.body.append(el); await el.updateComplete; return el;
}

function fileList(files: File[]): FileList {
  return { ...files, length: files.length, item: (index: number) => files[index] ?? null } as unknown as FileList;
}

describe('FileUpload element', () => {
  beforeEach(() => { clearLocaleContext(document); document.body.innerHTML = ''; });

  it('localizes runtime and accessibility copy while preserving host text', async () => {
    const el = await mount({ state: 'streaming', selectedFiles: [{ id: 'one', name: 'brief.pdf', status: 'uploading' }] });
    const seen = new Set<string>();
    setLocaleContext(document, {
      locale: 'es-MX',
      messages: ({ id, defaultMessage, values }) => {
        seen.add(id);
        const translated: Record<string, string> = {
          'fileUpload.state.streaming.title': 'Requisitos en camino',
          'fileUpload.state.streaming.detail': 'La selección sigue deshabilitada.',
          'fileUpload.dropFiles': 'Suelta archivos aquí',
          'fileUpload.browseFiles': 'Buscar archivos',
          'fileUpload.selectedFiles': 'Archivos seleccionados',
          'fileUpload.status.uploading': 'Subiendo',
          'fileUpload.remove': 'Quitar',
        };
        if (id === 'fileUpload.removeLabel') return `Quitar ${values.name}`;
        return translated[id] ?? defaultMessage;
      },
    });
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('.prompt')?.textContent).toBe('Suelta archivos aquí');
    expect(el.shadowRoot?.querySelector('.browse')?.textContent).toBe('Buscar archivos');
    expect(el.shadowRoot?.querySelector('.files')?.getAttribute('aria-label')).toBe('Archivos seleccionados');
    expect(el.shadowRoot?.querySelector('.file-status')?.textContent).toBe('Subiendo');
    expect(el.shadowRoot?.querySelector<HTMLButtonElement>('button')?.getAttribute('aria-label')).toBe('Quitar brief.pdf');
    expect(el.shadowRoot?.querySelector<HTMLButtonElement>('button')?.textContent).toBe('Quitar');
    expect(el.shadowRoot?.querySelector('.notice .state-title')?.textContent).toBe('Requisitos en camino');
    expect(el.shadowRoot?.querySelector('.file-name')?.textContent).toBe('brief.pdf');
    expect(seen).toContain('fileUpload.removeLabel');
  });

  it('associates visible help and validation with a native file input', async () => {
    const el = await mount({ errorMessage: 'One file exceeds 10 MB.' });
    const input = el.shadowRoot?.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input?.getAttribute('aria-describedby')).toBe('file-upload-help file-upload-error');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(el.shadowRoot?.querySelector('label')?.getAttribute('for')).toBe(input?.id);
    expect(el.shadowRoot?.querySelector('#file-upload-error[role="alert"]')?.textContent).toContain('exceeds 10 MB');
  });

  it('reports only serializable metadata, clears the native input, and retains no File object', async () => {
    const el = await mount();
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input')!;
    const source = new File(['contents'], 'evidence.pdf', { type: 'application/pdf', lastModified: 42 });
    Object.defineProperty(input, 'files', { configurable: true, value: fileList([source]) });
    const seen: unknown[] = [];
    el.addEventListener('aui-file-selection-requested', (event) => seen.push((event as CustomEvent).detail));
    input.dispatchEvent(new Event('change'));
    expect(seen).toEqual([{ files: [{ name: 'evidence.pdf', size: 8, type: 'application/pdf', lastModified: 42 }], rejectedCount: 0, accept: '.pdf,image/png' }]);
    expect((seen[0] as { files: unknown[] }).files[0]).not.toBeInstanceOf(File);
    expect(input.value).toBe('');
  });

  it('prevents file navigation and bounds a single-file drop', async () => {
    const el = await mount({ multiple: false });
    const dropzone = el.shadowRoot!.querySelector<HTMLElement>('.dropzone')!;
    const files = fileList([
      new File(['a'], 'first.txt', { lastModified: 10 }),
      new File(['b'], 'second.txt', { lastModified: 20 }),
    ]);
    const event = new Event('drop', { cancelable: true }) as DragEvent;
    Object.defineProperty(event, 'dataTransfer', { value: { files } });
    const seen: unknown[] = [];
    el.addEventListener('aui-file-drop-requested', (item) => seen.push((item as CustomEvent).detail));
    dropzone.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(seen).toEqual([{ files: [{ name: 'first.txt', size: 1, type: '', lastModified: 10 }], rejectedCount: 1, accept: '.pdf,image/png' }]);
  });

  it('applies the single-file bound before reading metadata from a large drop', async () => {
    const el = await mount({ multiple: false });
    const dropzone = el.shadowRoot!.querySelector<HTMLElement>('.dropzone')!;
    const first = new File(['a'], 'first.txt', { lastModified: 10 });
    let indexedReads = 0;
    const files = new Proxy({ length: 50_000, item: (index: number) => index === 0 ? first : null }, {
      get(target, property, receiver) {
        if (typeof property === 'string' && /^\d+$/.test(property)) {
          indexedReads += 1;
          if (property !== '0') throw new Error('read beyond the accepted file count');
          return first;
        }
        return Reflect.get(target, property, receiver);
      },
    }) as unknown as FileList;
    const event = new Event('drop', { cancelable: true }) as DragEvent;
    Object.defineProperty(event, 'dataTransfer', { value: { files } });
    const seen: unknown[] = [];
    el.addEventListener('aui-file-drop-requested', (item) => seen.push((item as CustomEvent).detail));
    dropzone.dispatchEvent(event);
    expect(indexedReads).toBe(1);
    expect(seen).toEqual([{ files: [{ name: 'first.txt', size: 1, type: '', lastModified: 10 }], rejectedCount: 49_999, accept: '.pdf,image/png' }]);
  });

  it('bounds multi-file event metadata while preserving the request detail contract', async () => {
    const el = await mount({ accept: 'a'.repeat(2_000) });
    const dropzone = el.shadowRoot!.querySelector<HTMLElement>('.dropzone')!;
    const file = { name: 'n'.repeat(500), size: 1, type: 't'.repeat(500), lastModified: 10 } as File;
    let indexedReads = 0;
    const files = new Proxy({ length: 101, item: () => file }, {
      get(target, property, receiver) {
        if (typeof property === 'string' && /^\d+$/.test(property)) {
          indexedReads += 1;
          return file;
        }
        return Reflect.get(target, property, receiver);
      },
    }) as unknown as FileList;
    const event = new Event('drop', { cancelable: true }) as DragEvent;
    Object.defineProperty(event, 'dataTransfer', { value: { files } });
    let detail: { files: RequestedFile[]; rejectedCount: number; accept: string } | undefined;
    el.addEventListener('aui-file-drop-requested', (item) => {
      detail = (item as CustomEvent).detail as typeof detail;
    });
    dropzone.dispatchEvent(event);

    expect(indexedReads).toBe(100);
    expect(detail?.files).toHaveLength(100);
    expect(detail?.files[0]?.name).toHaveLength(255);
    expect(detail?.files[0]?.type).toHaveLength(256);
    expect(detail?.rejectedCount).toBe(1);
    expect(detail?.accept).toHaveLength(1_024);
    expect(FileUploadEntry.events.DropRequested?.detail.safeParse(detail).success).toBe(true);
  });

  it('renders host-owned metadata as inert text and requests clear by stable identity', async () => {
    const el = await mount({ selectedFiles: [{ id: 'one', name: '<img src=x>', sizeLabel: '1 KB', mediaType: 'text/plain', status: 'error', error: '**Rejected**' }] });
    expect(el.shadowRoot?.querySelector('.file-name')?.textContent).toBe('<img src=x>');
    expect(el.shadowRoot?.querySelector('.file img, .file strong')).toBeNull();
    const seen: unknown[] = [];
    el.addEventListener('aui-file-clear-requested', (event) => seen.push((event as CustomEvent).detail));
    el.shadowRoot?.querySelector<HTMLButtonElement>('button')?.click();
    expect(seen).toEqual([{ id: 'one', name: '<img src=x>' }]);
  });

  it('renders and emits selected-file metadata at its declared bounds', async () => {
    const name = 'n'.repeat(255);
    const sizeLabel = 's'.repeat(256);
    const mediaType = 'm'.repeat(256);
    const fileError = 'f'.repeat(1_024);
    const errorMessage = 'e'.repeat(2_000);
    const selectedFiles = [{ id: 'one', name, sizeLabel, mediaType, status: 'error' as const, error: fileError }];
    const el = await mount({ errorMessage, selectedFiles });

    expect(el.shadowRoot?.querySelector('.file-name')?.textContent).toHaveLength(255);
    expect(el.shadowRoot?.querySelector('.file-meta')?.textContent).toHaveLength(515);
    expect(el.shadowRoot?.querySelector('.file-error')?.textContent).toHaveLength(1_024);
    expect(el.shadowRoot?.querySelector('.error')?.textContent).toHaveLength(1_024);
    expect(el.shadowRoot?.querySelector<HTMLButtonElement>('button')?.getAttribute('aria-label')).toHaveLength(262);

    let detail: { id: string; name: string } | undefined;
    el.addEventListener('aui-file-clear-requested', (event) => { detail = (event as CustomEvent).detail as typeof detail; });
    el.shadowRoot?.querySelector<HTMLButtonElement>('button')?.click();
    expect(detail?.name).toHaveLength(255);
    expect(selectedFiles[0]?.name).toBe(name);
  });

  it.each([
    ['name', 256],
    ['sizeLabel', 257],
    ['mediaType', 257],
    ['error', 1_025],
  ] as const)('rejects selected-file %s beyond its runtime and schema bound', async (field, length) => {
    const item = { id: 'one', name: 'brief.pdf', [field]: 'x'.repeat(length) };
    const el = await mount({ selectedFiles: [item] });

    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(FileUploadEntry.props.safeParse({ label: 'Files', selectedFiles: [item], state: 'ready' }).success).toBe(false);
  });

  it('announces host-controlled lifecycle status changes politely', async () => {
    const el = await mount({ selectedFiles: [{ id: 'one', name: 'brief.pdf', status: 'uploading' }] });
    const status = el.shadowRoot?.querySelector('.file-status');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.textContent).toBe('Uploading');
  });

  it('retains known metadata but disables interaction while streaming, offline, or disabled', async () => {
    for (const props of [{ state: 'streaming' }, { state: 'offline' }, { disabled: true }] as const) {
      const el = await mount({ ...props, selectedFiles: [{ id: 'one', name: 'brief.pdf' }] });
      expect(el.shadowRoot?.querySelector('.file-name')?.textContent).toBe('brief.pdf');
      expect(el.shadowRoot?.querySelector<HTMLInputElement>('input')?.disabled).toBe(true);
      expect(el.shadowRoot?.querySelector<HTMLButtonElement>('button')?.disabled).toBe(true);
    }
  });

  it('keeps transient copy accessible without adding a second visible text row', async () => {
    const el = await mount({ state: 'streaming', selectedFiles: [{ id: 'one', name: 'brief.pdf' }] });
    const notice = el.shadowRoot?.querySelector<HTMLElement>('.notice');
    expect(notice?.parentElement?.classList.contains('heading')).toBe(true);
    expect(notice?.getAttribute('aria-label')).toContain('Selection stays unavailable');
    expect(notice?.querySelector('.state-detail')?.textContent).toContain('Selection stays unavailable');

    const css = (FileUploadClass.styles as unknown as { cssText: string }[]).at(-1)!.cssText;
    expect(css).toContain('.notice .state-title');
    expect(css).toContain('text-overflow: ellipsis');
    expect(css).toContain('.notice .state-detail');
    expect(css).toContain('clip-path: inset(50%)');
  });

  it('uses the error state for missing labels, duplicate ids, and malformed metadata', async () => {
    expect((await mount({ label: '' })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ selectedFiles: [{ id: 'same', name: 'a' }, { id: 'same', name: 'b' }] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ selectedFiles: [{ id: 'one', name: '' }] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('is axe-clean with selected files, validation, and native picker semantics', async () => {
    const el = await mount({
      errorMessage: 'Review the file type.',
      selectedFiles: [{ id: 'one', name: 'evidence.pdf', sizeLabel: '1 KB', status: 'error', error: 'This type is not accepted.' }],
    });
    const result = await axe.run(el, {
      rules: { 'color-contrast': { enabled: false }, 'target-size': { enabled: false } },
    });
    expect(result.violations.map((violation) => violation.id)).toEqual([]);
  });
});

describe('FileUpload catalog entry', () => {
  it('declares described schemas, states, request events, and host-safe preview data', () => {
    for (const state of REQUIRED_STATES) expect(FileUploadEntry.states[state]).toBeDefined();
    for (const schema of Object.values(FileUploadEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(FileUploadEntry.events.SelectionRequested?.browserName).toBe('aui-file-selection-requested');
    expect(FileUploadEntry.events.DropRequested?.browserName).toBe('aui-file-drop-requested');
    expect(FileUploadEntry.events.ClearRequested?.browserName).toBe('aui-file-clear-requested');
    expect(FileUploadEntry.parts).toContain('dropzone');
    expect(FileUploadEntry.parts).toContain('file-status');
    const previewFiles = FileUploadEntry.preview!.props.selectedFiles as unknown[];
    expect(previewFiles.every((item) => !(item instanceof File))).toBe(true);
    expect(FileUploadEntry.props.safeParse(FileUploadEntry.preview!.props).success).toBe(true);
    expect(FileUploadEntry.props.safeParse({ label: '   ', state: 'ready' }).success).toBe(false);
    expect(FileUploadEntry.props.safeParse({ label: 'Files', selectedFiles: [{ id: '', name: 'a' }], state: 'ready' }).success).toBe(false);
    expect(FileUploadEntry.props.safeParse({ label: 'Files', selectedFiles: Array.from({ length: 101 }, (_, index) => ({ id: String(index), name: 'a' })), state: 'ready' }).success).toBe(false);
    expect(FileUploadEntry.props.safeParse({ label: 'Files', selectedFiles: [{ id: 'x'.repeat(257), name: 'a' }], state: 'ready' }).success).toBe(false);
  });

  it('keeps declared and emitted CSS parts equal across its designed branches', async () => {
    const seen = new Set<string>();
    for (const props of [
      { state: 'ready', selectedFiles: [{ id: 'one', name: 'brief.pdf', sizeLabel: '1 KB', error: 'Rejected', status: 'error' }] },
      { state: 'loading', selectedFiles: [] },
      { state: 'error', selectedFiles: [] },
    ] as const) {
      const el = await mount(props as Partial<FileUpload>);
      for (const node of el.shadowRoot!.querySelectorAll('[part]')) {
        for (const part of (node.getAttribute('part') ?? '').split(/\s+/)) if (part) seen.add(part);
      }
      el.remove();
    }
    expect([...seen].sort()).toEqual([...FileUploadEntry.parts].sort());
  });
});

/**
 * The designed states carry SHAPE, not only words. The dropzone and the chosen
 * files stay on screen through all three arrival states, marked by a chip in
 * the heading, so each assertion checks the state"s own mark AND the content
 * that stayed readable underneath it.
 */
describe('FileUpload designed-state shape', () => {
  it('marks the loading chip with one skeleton bar, not a column of them', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.notice .state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-block, .sk-circle').length).toBe(0);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(skeleton?.textContent?.trim()).toBe('');
    expect(el.shadowRoot?.querySelector('.dropzone')).not.toBeNull();
  });

  it('shows the live indicator while streaming, beside the files already known', async () => {
    const el = await mount({
      state: 'streaming',
      selectedFiles: [{ id: 'a', name: 'brief.pdf', sizeLabel: '1 MB', mediaType: 'PDF', status: 'selected' }],
    });
    expect(el.shadowRoot?.querySelector('.notice[data-kind="streaming"] .state-dots')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('.file').length).toBe(1);
  });

  it('keeps the chosen files under offline, marked stale', async () => {
    const el = await mount({
      state: 'offline',
      selectedFiles: [{ id: 'a', name: 'brief.pdf', sizeLabel: '1 MB', mediaType: 'PDF', status: 'selected' }],
    });
    expect(el.shadowRoot?.querySelector('.notice[data-kind="offline"] .state-stale')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('.file').length).toBe(1);
  });
});
