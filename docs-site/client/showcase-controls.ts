type Props = Record<string, unknown>;
type Rule = readonly [prop: string, detail?: string];

const controlledEvents: Readonly<Record<string, Rule>> = {
  'aui-tab-selected': ['current', 'id'],
  'aui-reasoning-toggled': ['open'],
  'aui-checked-changed': ['checked'],
  'aui-toggle-change': ['checked'],
  'aui-radio-changed': ['value'],
  'aui-select-changed': ['value'],
  'aui-slider-input-requested': ['value'],
  'aui-number-input-requested': ['value'],
  'aui-number-input-increment-requested': ['value'],
  'aui-number-input-decrement-requested': ['value'],
  'aui-textarea-input-requested': ['value'],
  'aui-input-changed': ['value'],
  'aui-filter-selected': ['selected', 'id'],
  'aui-page-requested': ['page'],
  'aui-composer-input-changed': ['value'],
  'aui-interrupt-choice-requested': ['selected', 'id'],
};

type Preview = HTMLElement & { _props?: Props; _syncShowcaseProps?: () => void };

function applyProps(node: Preview, mounted: Element, props: Props) {
  for (const [name, value] of Object.entries(props)) Reflect.set(mounted, name, value);
  node._props = { ...node._props, ...props };
  node._syncShowcaseProps?.();
}

export function wireShowcaseControls(node: Preview, mounted: Element) {
  if (!node.closest('[data-component-showcase]')) return;
  const names = (node.dataset.eventNames ?? '').split(',');
  for (const name of names) {
    const rule = controlledEvents[name];
    if (!rule) continue;
    const [prop, key = prop] = rule;
    mounted.addEventListener(name, event => {
      if (event.target !== mounted || !(event instanceof CustomEvent)) return;
      const value = event.detail?.[key];
      if (value === undefined) return;
      applyProps(node, mounted, { [prop]: value });
    });
  }
}

const approvalActions = [
  { label: 'Approve decree', props: { decision: 'approved', execution: 'succeeded' }, feedback: 'Approved in the demo. Mach Evil is practicing an insufferable victory speech.' },
  { label: 'Keep the calendars as they are', props: { decision: 'denied' }, feedback: 'Declined. Fourteen fictional meetings escaped the 7:00 a.m. slot.' },
];

const receiptActions = [
  { label: 'Remove the upgrade', props: { phase: 'reversed', statusCopy: 'Upgrade removed. The example order is back to $0.' }, feedback: 'The upgrade is gone. He’s already preparing a counteroffer.' },
];

export function wireSceneActions(node: Preview, mounted: Element) {
  const scene = node.dataset.sceneCast;
  const entry = node.dataset.entry;
  if (scene === 'mach' && entry === 'ApprovalCard') installActions(node, mounted, approvalActions);
  if (scene === 'sales' && entry === 'UndoReceipt') installActions(node, mounted, receiptActions);
  if (scene === 'tony' && entry === 'Chart') {
    mounted.addEventListener('aui-chart-selection-requested', event => {
      const { category, series, value } = (event as CustomEvent).detail;
      if (category && Number.isFinite(value)) showSceneResult(`${category} · ${series}: ${value} orders`);
    });
  }
}

function showSceneResult(text: string, reset?: () => void) {
  const result = document.querySelector<HTMLElement>('[data-scene-result]');
  const outcome = result?.parentElement;
  const retry = outcome?.querySelector<HTMLButtonElement>('[data-scene-reset]');
  if (!result || !outcome || !retry) return;
  outcome.hidden = false;
  result.textContent = text;
  retry.hidden = !reset;
  retry.onclick = () => {
    outcome.hidden = true;
    reset?.();
    document.querySelector<HTMLElement>('#conversation-preview')?.focus({ preventScroll: true });
  };
}

function installActions(node: Preview, mounted: Element, actions: typeof approvalActions | typeof receiptActions) {
  for (const child of mounted.querySelectorAll(':scope > [data-docs-slot-demo]')) child.remove();
  for (const action of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.slot = 'actions';
    button.className = 'conversation-action';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      applyProps(node, mounted, action.props);
      showSceneResult(action.feedback, () => node.querySelector<HTMLButtonElement>('[data-controls-reset]')?.click());
      for (const choice of mounted.querySelectorAll<HTMLButtonElement>('button.conversation-action')) choice.disabled = true;
      document.querySelector<HTMLElement>('#conversation-preview')?.focus({ preventScroll: true });
    });
    mounted.append(button);
  }
}
