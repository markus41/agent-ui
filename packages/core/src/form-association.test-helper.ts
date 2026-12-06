import type { FormValue } from './form-association.js';

/**
 * A recording `ElementInternals`, because happy-dom 15 has none.
 *
 * The vitest environment implements neither `HTMLElement.attachInternals` nor
 * `ElementInternals`, so `FormAssociation` deliberately no-ops there (see the
 * note on its `internals` field). That is the right runtime behaviour and the
 * wrong test: it would leave the whole feature unproven. Installing this fake
 * on the prototype gives the ten entries something real to write into, and
 * gives a test something to read back — the values mirrored, the validity
 * raised, the custom states set, and the form the element believes it is in.
 *
 * Not a `.test.ts` file: vitest's `include` collects those as suites, and this
 * one has no tests in it. It imports nothing from vitest either, so it stays
 * usable from any runner.
 */

/** One `setValidity` call, kept in the order the element made them. */
export interface RecordedValidity {
  readonly flags: ValidityStateFlags;
  readonly message: string;
}

/** What a test reads back after driving an element. */
export interface RecordedInternals {
  /** Every value mirrored into the form, oldest first. */
  readonly formValues: readonly FormValue[];
  /** Every validity the element has claimed, oldest first. */
  readonly validities: readonly RecordedValidity[];
  /** The custom states set on the element, as `ElementInternals.states` would. */
  readonly states: Set<string>;
  /** The form this element sits in, resolved the way the platform resolves it. */
  readonly form: HTMLFormElement | null;
  /** The last value mirrored, or `undefined` when nothing has been mirrored. */
  readonly lastFormValue: FormValue | undefined;
  /** The last validity claimed, or `undefined` when none has been. */
  readonly lastValidity: RecordedValidity | undefined;
}

class FakeInternals implements RecordedInternals {
  readonly formValues: FormValue[] = [];
  readonly validities: RecordedValidity[] = [];
  readonly states = new Set<string>();

  constructor(private readonly host: HTMLElement) {}

  get form(): HTMLFormElement | null {
    return this.host.closest('form');
  }

  get lastFormValue(): FormValue | undefined {
    return this.formValues.at(-1);
  }

  get lastValidity(): RecordedValidity | undefined {
    return this.validities.at(-1);
  }

  setFormValue(value: FormValue): void {
    this.formValues.push(value);
  }

  setValidity(flags: ValidityStateFlags = {}, message = ''): void {
    // The platform's own rule, kept here so a test cannot pass while shipping
    // a flag nobody can read: a raised flag with no message is a TypeError.
    if (Object.values(flags).some(Boolean) && message === '') {
      throw new TypeError('setValidity was given a flag and no message.');
    }
    this.validities.push({ flags: { ...flags }, message });
  }
}

const RECORDED = new WeakMap<HTMLElement, RecordedInternals>();

/**
 * Puts the fake on `HTMLElement.prototype` and returns the undo.
 *
 * Call it before the first `document.createElement` of a form-associated
 * entry: `attachInternals` is called from the constructor, so an element built
 * before the install has no internals for the rest of its life.
 */
export function installFormInternals(): () => void {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'attachInternals');
  Object.defineProperty(HTMLElement.prototype, 'attachInternals', {
    configurable: true,
    writable: true,
    value(this: HTMLElement): ElementInternals {
      const fake = new FakeInternals(this);
      RECORDED.set(this, fake);
      return fake as unknown as ElementInternals;
    },
  });
  return () => {
    if (original === undefined) {
      delete (HTMLElement.prototype as { attachInternals?: unknown }).attachInternals;
      return;
    }
    Object.defineProperty(HTMLElement.prototype, 'attachInternals', original);
  };
}

/** The internals the given element attached, or a throw naming the mistake. */
export function internalsOf(element: HTMLElement): RecordedInternals {
  const recorded = RECORDED.get(element);
  if (recorded === undefined) {
    throw new Error(
      `<${element.localName}> attached no internals. Install the fake with ` +
        'installFormInternals() before the element is created.',
    );
  }
  return recorded;
}

/** A `FormData` read back as the ordered pairs a form would submit. */
export function formDataPairs(value: FormValue | undefined): readonly (readonly [string, string])[] {
  if (!(value instanceof FormData)) return [];
  return [...value.entries()].map(([key, entry]) => [key, String(entry)] as const);
}
