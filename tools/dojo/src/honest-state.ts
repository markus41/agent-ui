/**
 * The dojo's own state block.
 *
 * Every panel that can be empty, loading, broken or offline renders through
 * this, so the playground obeys the rule it demonstrates. The copy comes from
 * `states.ts`, which `states.test.ts` pushes through the library's own
 * `assertStateCopy`; this file only draws it.
 *
 * One thing it adds that a component's state block does not: a `reason` line.
 * A component's error copy has to be true for every host, so it names the shape
 * of the failure. A dev tool can do better — it knows the actual message — and
 * a page that says "could not be read" while withholding the parser's own words
 * is exactly the kind of vagueness this repository's state rules exist to
 * prevent.
 */
import type { SurfaceState } from '@ahling_dev/agent-ui-core';
import { el, setText } from './dom.js';
import type { PanelStateCopy } from './states.js';

export type StateBlock = {
  readonly root: HTMLElement;
  /** Draws one state. `reason` lines are appended verbatim under the detail. */
  readonly show: (state: SurfaceState, options?: ShowOptions) => void;
  readonly hide: () => void;
};

export type ShowOptions = {
  readonly reasons?: readonly string[];
  readonly onAction?: () => void;
};

export function stateBlock(copy: PanelStateCopy): StateBlock {
  const title = el('p', { className: 'state-title' });
  const detail = el('p', { className: 'state-detail' });
  const reasons = el('ul', { className: 'state-reasons' });
  const action = el('button', { className: 'action state-action' });
  action.type = 'button';
  let onAction: (() => void) | undefined;
  action.addEventListener('click', () => onAction?.());

  const root = el('div', {
    className: 'state',
    attrs: { role: 'status', 'aria-live': 'polite', hidden: '' },
    children: [title, detail, reasons, action],
  });

  return {
    root,
    show(state, options = {}) {
      const entry = copy[state];
      root.dataset['kind'] = state;
      root.hidden = false;
      setText(title, entry.title);
      setText(detail, entry.detail ?? '');
      detail.hidden = entry.detail === undefined;

      const lines = options.reasons ?? [];
      reasons.replaceChildren(...lines.map((line) => el('li', { className: 'state-reason', text: line })));
      reasons.hidden = lines.length === 0;

      // `states.ts:61` forbids an empty state with no action, so an `empty`
      // block always has a label. A block whose action the caller cannot wire
      // still shows the label as a sentence rather than a dead button.
      const hasAction = entry.action !== undefined;
      setText(action, entry.action ?? '');
      action.hidden = !hasAction || options.onAction === undefined;
      onAction = options.onAction;

      const note = hasAction && options.onAction === undefined ? entry.action : undefined;
      let hint = root.querySelector<HTMLElement>('.state-hint');
      if (note === undefined) {
        hint?.remove();
        return;
      }
      if (hint === null) {
        hint = el('p', { className: 'state-hint' });
        root.append(hint);
      }
      setText(hint, note);
    },
    hide() {
      root.hidden = true;
      delete root.dataset['kind'];
    },
  };
}
