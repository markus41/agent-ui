import { html } from 'lit';

export function mountPoint() {
  const root = document.getElementById('operation');
  if (!root) throw new Error('The showcase is missing its host.');
  return root;
}

export function focusDetail(root: HTMLElement) {
  root.querySelector<HTMLElement>('#detail-heading')?.focus();
}

export function restoreListFocus(root: HTMLElement, key: string) {
  const opener = root.querySelector<HTMLElement>(`[data-open="${CSS.escape(key)}"]`);
  (opener ?? root.querySelector<HTMLElement>('#list-filter'))?.focus();
}

export function backButton(label: string, onReturn: () => void) {
  return html`<button class="detail-back" type="button" @click=${onReturn}>${label}</button>`;
}
