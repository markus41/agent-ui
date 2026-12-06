import { beforeEach, describe, expect, it } from 'vitest';
import './number-input.js';
import { NumberInput as NumberInputClass, NumberInputEntry, type NumberInput } from './number-input.js';

async function mount(props: Partial<NumberInput> = {}): Promise<NumberInput> {
  const element = document.createElement('aui-number-input') as NumberInput;
  Object.assign(element, { label: 'Concurrent tasks', value: 4, min: 1, max: 12, step: 1, ...props });
  document.body.append(element);
  await element.updateComplete;
  return element;
}

function inputOf(element: NumberInput): HTMLInputElement {
  return element.shadowRoot!.querySelector<HTMLInputElement>('.input')!;
}

function buttonOf(element: NumberInput, kind: 'decrement' | 'increment'): HTMLButtonElement {
  return element.shadowRoot!.querySelector<HTMLButtonElement>(`.${kind}`)!;
}

describe('NumberInput element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('uses a native labelled number input with its range and step semantics', async () => {
    const element = await mount({ value: 4, min: 1, max: 12, step: 0.5 });
    const input = inputOf(element);
    expect(input.type).toBe('number');
    expect(input.labels?.[0]?.textContent).toBe('Concurrent tasks');
    expect(input.value).toBe('4');
    expect(input.min).toBe('1');
    expect(input.max).toBe('12');
    expect(input.step).toBe('0.5');
  });

  it('associates help and error text and announces an invalid value', async () => {
    const element = await mount({ help: 'Between 1 and 12.', error: 'Use 12 or fewer.' });
    const input = inputOf(element);
    expect(input.getAttribute('aria-describedby')).toBe('number-input-help number-input-error');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(element.shadowRoot?.querySelector('.error')?.getAttribute('role')).toBe('alert');
  });

  it('omits optional ARIA references and range bounds when they are absent', async () => {
    const element = await mount({ help: '', error: '', min: Number.NaN, max: Number.NaN });
    const input = inputOf(element);
    expect(input.hasAttribute('aria-describedby')).toBe(false);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.hasAttribute('min')).toBe(false);
    expect(input.hasAttribute('max')).toBe(false);
  });

  it('requests a typed value without adopting it as authoritative', async () => {
    const element = await mount({ value: 4 });
    const seen: unknown[] = [];
    element.addEventListener('aui-number-input-requested', (event) => seen.push((event as CustomEvent).detail));
    const input = inputOf(element);
    input.value = '7';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(seen).toEqual([{ value: 7 }]);
    expect(element.value).toBe(4);
    expect(input.value).toBe('4');
  });

  it('clamps only the typed request and restores the native control to the host value', async () => {
    const element = await mount({ value: 4, min: 1, max: 12 });
    const seen: unknown[] = [];
    element.addEventListener('aui-number-input-requested', (event) => seen.push((event as CustomEvent).detail));
    const input = inputOf(element);
    input.value = '99';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(seen).toEqual([{ value: 12 }]);
    expect(element.value).toBe(4);
    expect(input.value).toBe('4');
  });

  it('shows a value synchronously accepted by the host listener', async () => {
    const element = await mount({ value: 4 });
    element.addEventListener('aui-number-input-requested', (event) => {
      element.value = (event as CustomEvent<{ value: number }>).detail.value;
    });
    const input = inputOf(element);
    input.value = '7';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await element.updateComplete;
    expect(element.value).toBe(7);
    expect(inputOf(element).value).toBe('7');
  });

  it('emits separate decrement and increment requests without mutating value', async () => {
    const element = await mount({ value: 4, step: 2 });
    const seen: unknown[] = [];
    element.addEventListener('aui-number-input-decrement-requested', (event) =>
      seen.push(['down', (event as CustomEvent).detail]),
    );
    element.addEventListener('aui-number-input-increment-requested', (event) =>
      seen.push(['up', (event as CustomEvent).detail]),
    );
    buttonOf(element, 'decrement').click();
    buttonOf(element, 'increment').click();
    expect(seen).toEqual([
      ['down', { value: 2 }],
      ['up', { value: 6 }],
    ]);
    expect(element.value).toBe(4);
    expect(inputOf(element).value).toBe('4');
  });

  it('clamps step requests at the range and avoids decimal precision tails', async () => {
    const lower = await mount({ value: 1.1, min: 1, max: 2, step: 0.2 });
    const lowerSeen: unknown[] = [];
    lower.addEventListener('aui-number-input-decrement-requested', (event) =>
      lowerSeen.push((event as CustomEvent).detail),
    );
    buttonOf(lower, 'decrement').click();
    expect(lowerSeen).toEqual([{ value: 1 }]);

    const decimal = await mount({ value: 0.2, min: 0, max: 1, step: 0.1 });
    const decimalSeen: unknown[] = [];
    decimal.addEventListener('aui-number-input-increment-requested', (event) =>
      decimalSeen.push((event as CustomEvent).detail),
    );
    buttonOf(decimal, 'increment').click();
    expect(decimalSeen).toEqual([{ value: 0.3 }]);
  });

  it('keeps a transient empty edit until commit so a partial number can be completed', async () => {
    const element = await mount({ min: -10 });
    const seen: unknown[] = [];
    element.addEventListener('aui-number-input-requested', (event) => seen.push(event));
    const input = inputOf(element);
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(seen).toEqual([]);
    expect(element.value).toBe(4);
    expect(input.value).toBe('');

    input.value = '-2';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(seen).toHaveLength(1);
    expect((seen[0] as CustomEvent).detail).toEqual({ value: -2 });
    expect(input.value).toBe('4');
  });

  it('restores the host value when a transient partial edit is abandoned', async () => {
    const element = await mount();
    const input = inputOf(element);
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(input.value).toBe('4');
  });

  it('disables every mutation route while disabled or readonly', async () => {
    for (const props of [{ disabled: true }, { readOnly: true }]) {
      const element = await mount(props);
      const seen: Event[] = [];
      for (const name of [
        'aui-number-input-requested',
        'aui-number-input-decrement-requested',
        'aui-number-input-increment-requested',
      ]) {
        element.addEventListener(name, (event) => seen.push(event));
      }
      expect(buttonOf(element, 'decrement').disabled).toBe(true);
      expect(buttonOf(element, 'increment').disabled).toBe(true);
      const input = inputOf(element);
      input.value = '8';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      expect(seen).toEqual([]);
    }
  });

  it('uses native disabled bounds to prevent impossible step requests', async () => {
    const atMin = await mount({ value: 1, min: 1 });
    expect(buttonOf(atMin, 'decrement').disabled).toBe(true);
    const atMax = await mount({ value: 12, max: 12 });
    expect(buttonOf(atMax, 'increment').disabled).toBe(true);
  });

  it('preserves known geometry and disables controls beside accessible transient status', async () => {
    const element = await mount({ state: 'offline' });
    expect(inputOf(element).value).toBe('4');
    expect(inputOf(element).disabled).toBe(true);
    expect(buttonOf(element, 'decrement').disabled).toBe(true);
    const notice = element.shadowRoot?.querySelector<HTMLElement>('.state-notice');
    expect(notice?.parentElement?.classList.contains('heading')).toBe(true);
    expect(notice?.getAttribute('data-kind')).toBe('offline');
    expect(notice?.getAttribute('aria-label')).toContain('Lost contact');

    const css = (NumberInputClass.styles as unknown as { cssText: string }[]).at(-1)!.cssText;
    expect(css).toContain('.notice-title');
    expect(css).toContain('text-overflow: ellipsis');
    expect(css).toContain('.notice-detail');
    expect(css).toContain('clip-path: inset(50%)');
  });

  it('does not emit synthetic requests while a transient state is non-interactive', async () => {
    const element = await mount({ state: 'streaming' });
    const seen: Event[] = [];
    element.addEventListener('aui-number-input-requested', (event) => seen.push(event));
    const input = inputOf(element);
    input.value = '8';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(seen).toEqual([]);
  });

  it('coerces an unknown state to error', async () => {
    const element = await mount({ state: 'pending' as NumberInput['state'] });
    expect(element.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('renders an error state for unsafe direct-host numeric configuration', async () => {
    expect((await mount({ label: '' })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ value: Number.NaN })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ step: 0 })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ min: 12, max: 1 })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('NumberInput entry', () => {
  it('declares described props, all states, exact parts, and no projected children', () => {
    for (const schema of Object.values(NumberInputEntry.props.shape)) expect(schema.description).toBeTruthy();
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(NumberInputEntry.states[state as 'loading']).toBeDefined();
    }
    expect(NumberInputEntry.parts).toEqual([
      'root',
      'label',
      'help',
      'control',
      'decrement',
      'input',
      'increment',
      'error',
      'state',
      'state-glyph',
      'state-action',
    ]);
    expect(NumberInputEntry.acceptsChildren).toBe(false);
    expect(NumberInputEntry.personalization).toBeNull();
  });

  it('validates finite values and a positive finite step', () => {
    expect(() => NumberInputEntry.props.parse({ value: Number.NaN, label: 'Count', state: 'ready' })).toThrow();
    expect(() => NumberInputEntry.props.parse({ value: 1, label: 'Count', step: 0, state: 'ready' })).toThrow();
    expect(() => NumberInputEntry.props.parse({ value: 1, label: '', state: 'ready' })).toThrow();
    expect(() => NumberInputEntry.props.parse({ value: 1, label: '   ', state: 'ready' })).toThrow();
  });

  it('declares three clamped request-only events', () => {
    expect(Object.keys(NumberInputEntry.events)).toEqual([
      'InputRequested',
      'DecrementRequested',
      'IncrementRequested',
    ]);
    for (const event of Object.values(NumberInputEntry.events)) {
      expect(Object.keys(event.detail.shape)).toEqual(['value']);
      expect(event.detail.parse({ value: 4 })).toEqual({ value: 4 });
    }
  });

  it('previews a bounded usable quantity', () => {
    expect(NumberInputEntry.preview?.props).toMatchObject({
      value: 4,
      label: 'Concurrent tasks',
      min: 1,
      max: 12,
      step: 1,
      state: 'ready',
    });
  });
});

/**
 * The designed states carry SHAPE, not only words. This component keeps its
 * field on screen through all three arrival states and marks it with a compact
 * notice instead, so the assertions below check both halves: the mark the
 * state owns, and the number that stayed readable underneath it.
 */
describe('NumberInput designed-state shape', () => {
  it('marks the loading notice with a skeleton bar rather than a glyph', async () => {
    const el = await mount({ state: 'loading' });
    const notice = el.shadowRoot?.querySelector('.state[data-kind="loading"]');
    expect(notice?.querySelector('.sk-line')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.input')).not.toBeNull();
  });

  it('shows the live indicator while streaming, beside the number already known', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
    expect(inputOf(el).value).toBe('4');
  });

  it('keeps the last number under offline, marked stale and out of action', async () => {
    const el = await mount({ state: 'offline' });
    expect(
      el.shadowRoot?.querySelector('.state[data-kind="offline"] .state-stale'),
    ).not.toBeNull();
    expect(inputOf(el).value).toBe('4');
    // Readable, not editable: a stale figure someone could type into would be
    // a change the host never hears about.
    expect(inputOf(el).disabled).toBe(true);
  });
});
