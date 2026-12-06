import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/attachment-chip/attachment-chip.js';
import { FileUpload } from '../../../packages/core/dist/components/file-upload/file-upload.js';

type AttachmentFile = Pick<File, 'name' | 'size'>;
type Attachment =
  | { phase: 'empty' }
  | { phase: 'inspecting' | 'attached'; file: AttachmentFile }
  | { phase: 'failed'; file: AttachmentFile; error: string };

function failure({ name, size }: AttachmentFile): string {
  if (!/\.(pdf|txt)$/i.test(name)) return 'Choose a PDF or plain text file.';
  if (size > 2_000_000) return 'Choose a file smaller than 2 MB.';
  return '';
}

function toMetadata(value: unknown): AttachmentFile | null {
  if (typeof value !== 'object' || value === null || !('name' in value) || !('size' in value)) return null;
  return typeof value.name === 'string' && value.name.trim() !== ''
    && typeof value.size === 'number' && Number.isSafeInteger(value.size) && value.size >= 0
    ? { name: value.name, size: value.size }
    : null;
}

export function mountAttachment() {
  const output = document.getElementById('handoff-attachment');
  const status = document.querySelector('#handoff-attachment-status');
  const sample = document.querySelector('#handoff-sample');
  const uploader = document.querySelector('aui-file-upload');
  if (!output || !status || !(sample instanceof HTMLButtonElement) || !(uploader instanceof FileUpload)) return;

  let attachment: Attachment = { phase: 'empty' };
  uploader.accept = '.pdf,.txt';

  const paint = (message: string) => {
    const item = attachment;
    status.textContent = message;
    render(item.phase === 'empty' ? nothing : html`
      <aui-attachment-chip
        name=${item.file.name}
        .sizeBytes=${item.file.size}
        .kind=${item.file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'unknown'}
        .statusText=${item.phase === 'failed' ? item.error : message}
        ?busy=${item.phase === 'inspecting'} ?failed=${item.phase === 'failed'} removable
        @aui-attachment-remove-requested=${() => { clear(); sample.focus(); }}
      ></aui-attachment-chip>
    `, output);
  };

  function clear() {
    attachment = { phase: 'empty' };
    paint('Attachment removed.');
  }

  function inspect(file: AttachmentFile) {
    const request: Attachment = { phase: 'inspecting', file };
    const replacing = attachment.phase !== 'empty';
    attachment = request;
    paint(replacing ? 'Inspecting replacement…' : 'Inspecting file…');
    window.setTimeout(() => {
      if (attachment !== request) return;
      const error = failure(file);
      attachment = error ? { phase: 'failed', file, error } : { phase: 'attached', file };
      paint(error || 'Ready to attach.');
    }, 450);
  }

  function onFile(event: Event) {
    if (!(event instanceof CustomEvent) || !Array.isArray(event.detail?.files)) return;
    const file = toMetadata(event.detail.files[0]);
    if (file) inspect(file);
  }

  uploader.addEventListener('aui-file-selection-requested', onFile);
  uploader.addEventListener('aui-file-drop-requested', onFile);
  sample.addEventListener('click', () => inspect({ name: 'ramp-inspection.pdf', size: 48_120 }));
  document.querySelector('#handoff-rejected')?.addEventListener('click', () => {
    inspect({ name: 'dock-recording.mov', size: 4_240_032 });
  });

  return {
    current: () => attachment,
    clear,
  };
}
