import type { AttachmentChip } from '../../packages/core/dist/components/attachment-chip/attachment-chip.js';

export function wireAttachment(root: HTMLElement) {
  const picker = root.querySelector<HTMLInputElement>('input[type="file"]');
  const attach = root.querySelector<HTMLButtonElement>('button');
  const status = root.querySelector<HTMLElement>('[data-attachment-status]');
  const chip = root.querySelector<AttachmentChip>('aui-attachment-chip');
  if (!picker || !attach || !status || !chip) return () => '';

  function show(file?: File) {
    chip.hidden = !file;
    chip.name = file?.name ?? '';
    chip.itemKey = 'local-draft';
    chip.sizeBytes = file?.size ?? null;
    chip.kind = 'unknown';
    chip.statusText = 'Local draft only';
    attach.textContent = file ? 'Replace attachment' : 'Attach file';
  }

  attach.addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => {
    const file = picker.files?.[0];
    if (!file) return;
    show(file);
    status.textContent = 'Only the filename is shown in the transcript. File contents stay on this device.';
  });
  chip.addEventListener('aui-attachment-remove-requested', () => {
    picker.value = '';
    show();
    status.textContent = 'Attachment removed.';
    attach.focus();
  });
  return () => chip.name;
}
