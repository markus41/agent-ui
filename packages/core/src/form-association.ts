import type { LitElement } from 'lit';

/**
 * Form association, once, for every entry that holds an answer.
 *
 * Ten catalog entries are answers a person gives — text, a number, a pick, a
 * tick, a switch, a position, a file. Until now none of them existed as far as
 * a `<form>` was concerned: a host had to listen for the component's own event,
 * keep a parallel copy of the value, and hand-roll submission. A
 * form-associated custom element needs none of that. It puts its own value
 * into the form's entry list, answers `form.checkValidity()`, and is reset and
 * restored by the browser like a native control.
 *
 * ### Why a controller and not a base class
 *
 * The ten do not share a base: eight extend `SurfaceElement`, `toggle` and
 * `choice-row` extend `LitElement` directly. They also disagree about what a
 * "value" is — a string, a number, a tick, one option, several options, a list
 * of files. A mixin would have to be applied to both bases and still take the
 * same per-entry configuration this object takes. So the shared thing is a
 * controller, and the per-entry thing is six small functions.
 *
 * ### What each entry still writes itself
 *
 * The browser looks the three form lifecycle callbacks up on the custom
 * element DEFINITION, which is built from the class prototype when
 * `customElements.define` runs. An instance field cannot supply them, so each
 * element declares three one-line methods that delegate here, plus
 * `static formAssociated = true`. That is the whole per-entry cost.
 */

/** What `ElementInternals.setFormValue` accepts. */
export type FormValue = string | File | FormData | null;

/** What the browser hands back to `formStateRestoreCallback`. */
export type FormRestoreValue = string | File | FormData;

/**
 * The facts an entry states about its own value. Everything else — when to
 * mirror, how to attach internals, what `valueMissing` means — is shared.
 */
export type FormAssociationConfig = {
  /**
   * The entry's value in the shape a form submits: a string for text-like
   * answers, `'on'` or `null` for a tick, a `FormData` for a multi-value
   * answer, `null` for "no answer at all".
   */
  readonly formValue: () => FormValue;
  /** Whether the entry holds no answer. With `required`, this is `valueMissing`. */
  readonly empty: () => boolean;
  /** The words shown for the flags raised. Never empty — the platform throws. */
  readonly message: (flags: ValidityStateFlags) => string;
  /** The value to return to on form reset, in the entry's own terms. */
  readonly snapshot: () => unknown;
  /** Adopt a snapshot (reset) or a browser-restored value (state restore). */
  readonly adopt: (value: unknown) => void;
  /** Validity the entry already knows about, such as a range it is outside. */
  readonly flags?: () => ValidityStateFlags;
  /** How a disabled fieldset reaches an entry that has no `disabled` property. */
  readonly disable?: (disabled: boolean) => void;
};

/** The message used when an entry's own copy resolves to nothing. */
const FALLBACK_MESSAGE = 'This answer is not accepted yet.';

/**
 * One multi-value entry's `FormData`, keyed by the element's `name` attribute.
 *
 * `name` is read as an ATTRIBUTE, not a property: the form entry list is built
 * by the browser from the content attribute, so a host that only ever set a
 * `.name` property would submit under an empty key.
 */
export function formDataOf(host: HTMLElement, values: readonly string[]): FormData | null {
  if (values.length === 0) return null;
  const name = host.getAttribute('name') ?? '';
  const data = new FormData();
  for (const value of values) data.append(name, value);
  return data;
}

/**
 * A restored or reset value read back as the string list a multi-value entry
 * adopts. One helper rather than the same three-branch ternary in `select` and
 * `choice-row`, both of which hold either one string or several.
 */
export function asStrings(value: unknown): readonly string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  return typeof value === 'string' && value !== '' ? [value] : [];
}

export class FormAssociation {
  /**
   * `undefined` where the runtime has no usable `ElementInternals`.
   *
   * Two separate gaps, and both are real. A runtime may have no
   * `attachInternals` at all — Safari shipped custom elements years before it
   * shipped either half of this API — and an unguarded call there is a
   * CONSTRUCTOR throw, which takes the element itself down rather than just
   * its form behaviour. And a runtime may hand back an `ElementInternals` that
   * is only partly implemented: happy-dom 15, this repo's vitest environment,
   * returns one with no `setFormValue` on it, so a `typeof attachInternals`
   * test alone would still throw on the first render. Both are checked, and
   * everything below no-ops instead, so an entry on a runtime without form
   * association is exactly what it was before U-061.
   */
  readonly internals: ElementInternals | undefined;

  private snapshotted = false;
  private initial: unknown;

  constructor(
    private readonly host: LitElement,
    private readonly config: FormAssociationConfig,
  ) {
    const attached =
      typeof this.host.attachInternals === 'function' ? this.host.attachInternals() : undefined;
    this.internals = typeof attached?.setFormValue === 'function' ? attached : undefined;
    // A controller, not an `updated()` override: several of the ten already
    // own `updated()`. A controller cannot be overridden away, and it fires
    // for a host-set value and a person-typed one alike — both are ordinary
    // reactive updates.
    this.host.addController({ hostUpdated: () => this.sync() });
  }

  /** The live validity, for a host that wants it without reaching into internals. */
  get validity(): ValidityState | undefined {
    return this.internals?.validity;
  }

  /** The message behind that validity, or an empty string when valid. */
  get validationMessage(): string {
    return this.internals?.validationMessage ?? '';
  }

  /**
   * Whether the entry is required.
   *
   * Read from a declared `required` PROPERTY where the entry has one
   * (`textarea`), and from the content attribute otherwise — nine of the ten
   * declare no such prop, and `<aui-checkbox required>` inside a form is how
   * a consumer says it. See `docs/components/using-components.md`.
   */
  private get required(): boolean {
    const declared = (this.host as { required?: unknown }).required;
    return typeof declared === 'boolean' ? declared : this.host.hasAttribute('required');
  }

  /** Mirrors the value and the validity into the form. Runs on every update. */
  sync(): void {
    if (!this.snapshotted) {
      // The first update, not the constructor: parsed attributes arrive AFTER
      // a custom element's constructor runs, so a snapshot taken there would
      // be the class default and a form reset would wipe the markup's value.
      this.snapshotted = true;
      this.initial = this.config.snapshot();
    }
    const internals = this.internals;
    if (internals === undefined) return;
    internals.setFormValue(this.config.formValue());
    const flags: ValidityStateFlags = { ...this.config.flags?.() };
    if (this.required && this.config.empty()) flags.valueMissing = true;
    const invalid = Object.values(flags).some(Boolean);
    // `setValidity` throws a TypeError when a flag is set and the message is
    // empty, which is why `message()` is a required part of the config.
    internals.setValidity(
      invalid ? flags : {},
      invalid ? this.config.message(flags) || FALLBACK_MESSAGE : '',
    );
  }

  /** `formResetCallback`: back to the value the entry first rendered with. */
  reset(): void {
    if (!this.snapshotted) return;
    this.config.adopt(this.initial);
  }

  /** `formDisabledCallback`: a disabled fieldset or form disables the entry. */
  disabledChanged(disabled: boolean): void {
    if (this.config.disable !== undefined) this.config.disable(disabled);
    else (this.host as { disabled?: boolean }).disabled = disabled;
  }

  /**
   * `formStateRestoreCallback`: the browser hands back exactly what
   * `setFormValue` was given, so a `FormData` comes back as one — flattened
   * here to the string list every multi-value entry adopts.
   */
  restore(state: FormRestoreValue): void {
    this.config.adopt(
      state instanceof FormData
        ? [...state.values()].filter((value): value is string => typeof value === 'string')
        : state,
    );
  }
}
