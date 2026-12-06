import type { ReactiveControllerHost } from 'lit';

export type FormValueHost = ReactiveControllerHost & Element;

/** The shape a control's value takes: one picked value, or many. */
export type FormValue = string | readonly string[];

export interface FormValueOptions {
  /** Whether the control is in its many-values mode. */
  readonly isMultiple: () => boolean;
}

/**
 * The single-or-many value shape a picking control carries, and the one
 * correction a controlled native control needs.
 *
 * ### Why the mode decides the shape, not the count
 *
 * A caller that switched on `multiple` and got a bare string back for a
 * one-item pick would have to type-test every event it received. So
 * {@link next} reports an array whenever the control is in multiple mode, even
 * for a single pick, and a plain string when it is not.
 *
 * ### What this does not own
 *
 * It does not write the host's `value`, dispatch the change event, or decide
 * what an unmatched value means. Those stay in the component, where the event
 * name, the detail shape and the timing relative to the host's own controlled
 * update are all visible in one place.
 *
 * The one correction deliberately left in `aui-select` is its
 * `selectedIndex = -1` guard — a single native `<select>` silently picks its
 * FIRST row when none of its options matches the controlled value, and both
 * the detection and the fix are specific to the native element being
 * corrected. Generalising it here would have quietly changed which values
 * count as a match.
 *
 * ### Why it is not registered with `addController`
 *
 * It holds no state and no subscription, so every `ReactiveController` hook
 * would be empty — and Lit's own type rejects a hookless implementation. The
 * controllers that register are the ones with something to tear down:
 * `LocaleController` unsubscribes (`locale-controller.ts:23-30`) and
 * `OverlayController` drops its retained focus target.
 */
export class FormValueController {
  constructor(
    private readonly host: FormValueHost,
    private readonly options: FormValueOptions,
  ) {}

  /**
   * A value of either shape read as the list of picked values.
   *
   * The empty string is NOT a picked value: it is what a control holds when
   * nothing is picked, and treating it as a selection would make a placeholder
   * row look chosen.
   */
  toValues(value: FormValue): readonly string[] {
    if (Array.isArray(value)) return value as readonly string[];
    return typeof value === 'string' && value !== '' ? [value] : [];
  }

  /**
   * Every value currently selected in a native control.
   *
   * Reads `options` filtered rather than `selectedOptions`: the same set,
   * through one code path that serves both the single and multiple modes.
   */
  readSelected(control: HTMLSelectElement): readonly string[] {
    return [...control.options].filter((option) => option.selected).map((option) => option.value);
  }

  /**
   * The value to report for a set of chosen values, in the control's own shape.
   *
   * Returns a fresh array each call in multiple mode, so a consumer can hand
   * the host's `value` and the event detail two independent copies rather than
   * one object a listener could mutate out from under the element.
   */
  next(chosen: readonly string[]): FormValue {
    return this.options.isMultiple() ? [...chosen] : (chosen[0] ?? '');
  }
}
