import '../../../packages/core/dist/components/clipboard/clipboard.js';
import { Clipboard } from '../../../packages/core/dist/components/clipboard/clipboard.js';

export function eventText(event: Event, key: string): string {
  if (!(event instanceof CustomEvent)) return '';
  const value: unknown = event.detail?.[key];
  return typeof value === 'string' ? value : '';
}

export function focusControl(root: ParentNode, id: string) {
  const target = root.querySelector<HTMLElement>('#' + CSS.escape(id));
  const control = target?.shadowRoot?.querySelector<HTMLElement>('button:not([disabled]), a[href]');
  (control ?? target)?.focus();
}

export async function copyText(event: Event, value: string, feedback: HTMLElement | null, name: string): Promise<void> {
  const control = event.currentTarget;
  if (!(control instanceof Clipboard) || eventText(event, 'value') !== value) return;
  try {
    await navigator.clipboard.writeText(value);
    control.copied = true;
    if (feedback) feedback.textContent = name + ' copied.';
  } catch {
    if (feedback) feedback.textContent = 'Clipboard unavailable. Select and copy the text shown above.';
  }
}
