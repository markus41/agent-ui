import { describe, it, expect } from 'vitest';
import { LitElement } from 'lit';
import { customElement } from 'lit/decorators.js';
import { FormValueController } from './form-value-controller.js';

@customElement('form-value-test-host')
class FormValueTestHost extends LitElement {}

function controller(multiple: boolean): FormValueController {
  const el = document.createElement('form-value-test-host') as FormValueTestHost;
  document.body.append(el);
  return new FormValueController(el, { isMultiple: () => multiple });
}

/**
 * `multiple` is not decoration here: a SINGLE native select always keeps
 * exactly one option selected, so it can express neither a multi-selection nor
 * an empty one. A fixture without it silently tests something else.
 */
function selectWith(values: string[], selected: string[]): HTMLSelectElement {
  const control = document.createElement('select');
  control.multiple = true;
  for (const value of values) {
    const option = document.createElement('option');
    option.value = value;
    option.selected = selected.includes(value);
    control.append(option);
  }
  return control;
}

describe('FormValueController', () => {
  it('reads either value shape as the list of picked values', () => {
    const single = controller(false);
    expect(single.toValues('finance')).toEqual(['finance']);
    expect(single.toValues(['finance', 'legal'])).toEqual(['finance', 'legal']);
  });

  it('treats the empty string as nothing picked, not as a picked value', () => {
    // A control holds '' when nothing is picked. Reading it as a selection is
    // what would make a placeholder row look chosen.
    expect(controller(false).toValues('')).toEqual([]);
    expect(controller(true).toValues([])).toEqual([]);
  });

  it('lets the MODE decide the reported shape, not the count', () => {
    // A caller that switched on `multiple` and got a bare string back for a
    // one-item pick would have to type-test every event it received.
    expect(controller(true).next(['operations'])).toEqual(['operations']);
    expect(controller(false).next(['operations'])).toBe('operations');
  });

  it('reports the empty string when nothing is chosen in single mode', () => {
    expect(controller(false).next([])).toBe('');
    expect(controller(true).next([])).toEqual([]);
  });

  it('returns an independent array each call, so value and detail cannot alias', () => {
    // The consumer hands one copy to its `value` and one to the event detail;
    // a listener mutating the detail must not reach into what the element holds.
    const many = controller(true);
    const chosen = ['finance', 'operations'];
    const first = many.next(chosen) as string[];
    const second = many.next(chosen) as string[];
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    first.push('legal');
    expect(second).toEqual(['finance', 'operations']);
  });

  it('reads every selected value from a native control, in document order', () => {
    const control = selectWith(['finance', 'operations', 'legal'], ['legal', 'finance']);
    expect(controller(true).readSelected(control)).toEqual(['finance', 'legal']);
  });

  it('reads an empty list from a control with nothing selected', () => {
    const control = selectWith(['finance', 'operations'], []);
    expect(controller(true).readSelected(control)).toEqual([]);
  });
});
