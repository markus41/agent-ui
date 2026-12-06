type OverlayElement = Element & { open: boolean };

export function wireShowcaseLauncher(node: Element, mounted: Element) {
  const trigger = node.querySelector<HTMLButtonElement>('[data-showcase-launcher]');
  if (!trigger || !('open' in mounted)) return false;

  const panel = mounted as OverlayElement;
  const setOpen = (open: boolean) => {
    panel.open = open;
    trigger.setAttribute('aria-expanded', String(open));
  };
  trigger.onclick = () => setOpen(true);
  trigger.setAttribute('aria-expanded', String(panel.open));
  panel.addEventListener(`${panel.localName}-dismissed`, () => setOpen(false));
  panel.addEventListener('aui-menu-item-selected', () => setOpen(false));
  panel.addEventListener('aui-command-palette-command-selected', () => setOpen(false));
  return true;
}

function wireSavedView(showcase: Element) {
  const dialog = showcase.querySelector<HTMLDialogElement>('[data-showcase-view]');
  const input = dialog?.querySelector<HTMLInputElement>('[name="viewName"]');
  const feedback = showcase.querySelector<HTMLElement>('[data-showcase-feedback]');
  if (!dialog || !input || !feedback) return;

  showcase.addEventListener('aui-empty-state-action-activated', () => {
    dialog.returnValue = '';
    input.value = '';
    input.setCustomValidity('');
    dialog.showModal();
  });
  input.addEventListener('input', () => input.setCustomValidity(''));
  dialog.querySelector('form')?.addEventListener('submit', event => {
    if (event.submitter?.getAttribute('value') !== 'save' || input.value.trim()) return;
    event.preventDefault();
    input.setCustomValidity('Enter a view name.');
    input.reportValidity();
  });
  dialog.addEventListener('close', () => {
    const name = input.value.trim();
    if (dialog.returnValue !== 'save' || !name) return;
    feedback.textContent = `Created “${name}” in this example.`;
  });
}

export function initShowcase() {
  const showcase = document.querySelector('[data-component-showcase]');
  if (!showcase) return;
  wireSavedView(showcase);
  const source = showcase.querySelector<HTMLDetailsElement>('[data-showcase-source]');
  source?.closest('section')?.addEventListener('aui-work-item-card-action', () => {
    source.hidden = false;
    source.open = true;
    source.querySelector('summary')?.focus();
  });
}
