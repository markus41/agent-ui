/**
 * The dojo's own DOM layer.
 *
 * Plain elements and plain listeners. The dojo defines NO custom element of its
 * own, deliberately: the lane rules require every decorated Lit field to use the
 * `accessor` keyword because this repository enables `experimentalDecorators`
 * nowhere, and the failure mode is a runtime throw whose message never mentions
 * `accessor`. A playground with zero decorated fields cannot reach that trap,
 * and a playground is the wrong place to add an eighty-first element anyway —
 * the components under glass are the product, the glass is not.
 *
 * Everything here creates once and mutates in place. Nothing calls
 * `replaceChildren` on a mounted example: audit C item 5 is that the docs site's
 * full unmount-and-remount per control change "will not scale to the roadmap's
 * latency/failure-simulation or AG-UI replay-scrubbing", and this file is where
 * that discipline either holds or does not.
 */

export type ElementOptions = {
  readonly className?: string;
  readonly text?: string;
  readonly attrs?: Readonly<Record<string, string>>;
  readonly children?: readonly Node[];
};

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: ElementOptions = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.className !== undefined) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  for (const [name, value] of Object.entries(options.attrs ?? {})) node.setAttribute(name, value);
  if (options.children) node.append(...options.children);
  return node;
}

/** A custom element by tag name, typed as the surface the dojo assigns props onto. */
export function surface(tagName: string): HTMLElement & Record<string, unknown> {
  return document.createElement(tagName) as HTMLElement & Record<string, unknown>;
}

/** Sets `textContent` only when it differs, so an unchanged label costs no layout. */
export function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** Sets or removes an attribute from a nullable value, in one call. */
export function setAttr(node: Element, name: string, value: string | undefined): void {
  if (value === undefined) node.removeAttribute(name);
  else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

export type SelectOption<T extends string | number> = {
  readonly value: T;
  readonly label: string;
};

/**
 * A labelled `<select>`.
 *
 * Returns the wrapper and a `set` so a caller can push a value in without
 * re-creating the control — restoring a share link must not rebuild the bar.
 */
export function selectField<T extends string | number>(
  label: string,
  options: readonly SelectOption<T>[],
  value: T,
  onChange: (next: string) => void,
): { readonly field: HTMLLabelElement; readonly set: (next: T) => void } {
  const select = el('select', { className: 'control-input' });
  for (const option of options) {
    const node = el('option', { text: option.label });
    node.value = String(option.value);
    select.append(node);
  }
  select.value = String(value);
  select.addEventListener('change', () => onChange(select.value));
  const field = el('label', {
    className: 'control',
    children: [el('span', { className: 'control-label', text: label }), select],
  });
  return { field, set: (next) => (select.value = String(next)) };
}

/** A toggle rendered as a real checkbox, so it is keyboard-reachable by construction. */
export function checkField(
  label: string,
  checked: boolean,
  onChange: (next: boolean) => void,
): { readonly field: HTMLLabelElement; readonly set: (next: boolean) => void } {
  const input = el('input', { className: 'control-check' });
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  const field = el('label', {
    className: 'control control-inline',
    children: [input, el('span', { className: 'control-label', text: label })],
  });
  return { field, set: (next) => (input.checked = next) };
}

export function button(
  label: string,
  onClick: () => void,
  options: { readonly className?: string; readonly attrs?: Readonly<Record<string, string>> } = {},
): HTMLButtonElement {
  const node = el('button', {
    className: options.className ?? 'action',
    text: label,
    ...(options.attrs === undefined ? {} : { attrs: options.attrs }),
  });
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

/**
 * A bounded, newest-first log.
 *
 * Every tab has one, and every one of them is fed by REAL events off the real
 * elements rather than by the code that triggered them — the docs site's own
 * `wireEventLog` discipline, which is what makes the log evidence rather than
 * narration.
 */
export class EventLog {
  readonly list: HTMLOListElement;
  readonly #limit: number;
  #count = 0;

  constructor(limit = 40) {
    this.#limit = limit;
    this.list = el('ol', { className: 'event-log', attrs: { 'aria-live': 'polite' } });
    this.list.append(el('li', { className: 'event-empty', text: 'No events yet.' }));
  }

  record(name: string, detail?: unknown): void {
    if (this.#count === 0) this.list.replaceChildren();
    this.#count += 1;
    const row = el('li', {
      className: 'event-row',
      children: [
        el('code', { className: 'event-name', text: name }),
        el('span', {
          className: 'event-detail',
          text: detail === undefined ? '' : safeJson(detail),
        }),
      ],
    });
    this.list.prepend(row);
    while (this.list.children.length > this.#limit) this.list.lastElementChild?.remove();
  }

  clear(): void {
    this.#count = 0;
    this.list.replaceChildren(el('li', { className: 'event-empty', text: 'No events yet.' }));
  }
}

/** `JSON.stringify` that survives a cyclic or unserialisable detail. */
export function safeJson(value: unknown, indent = 0): string {
  try {
    return JSON.stringify(value, null, indent) ?? String(value);
  } catch {
    return '[not serialisable]';
  }
}

/** Forwards every named event off `source` into `log`, and returns the teardown. */
export function logEvents(source: EventTarget, names: readonly string[], log: EventLog): () => void {
  const listeners = names.map((name) => {
    const listener = (event: Event): void => log.record(name, (event as CustomEvent).detail);
    source.addEventListener(name, listener);
    return () => source.removeEventListener(name, listener);
  });
  return () => {
    for (const off of listeners) off();
  };
}
