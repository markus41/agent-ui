import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
// The bare specifier, not './manifest.js': every component registers itself
// into the PACKAGE ROOT's registry, and importing the source module directly
// would read a second, empty one. Same reason `index.ts` gives for its own
// bare import.
import { getCatalog } from '@ahling_dev/agent-ui-core';
import {
  installFormInternals,
  internalsOf,
  formDataPairs,
  type RecordedInternals,
} from './form-association.test-helper.js';
import './components/text-input/text-input.js';
import './components/number-input/number-input.js';
import './components/textarea/textarea.js';
import './components/select/select.js';
import './components/checkbox/checkbox.js';
import './components/radio-group/radio-group.js';
import './components/toggle/toggle.js';
import './components/slider/slider.js';
import './components/file-upload/file-upload.js';
import './components/choice-row/choice-row.js';

// Module scope, not `beforeAll`: `attachInternals` is called from an element's
// CONSTRUCTOR, so the fake has to be on the prototype before the first
// `document.createElement` below. Importing a component module only registers
// the tag, so nothing has been constructed by the time this line runs.
const uninstall = installFormInternals();

/** The `name` every case submits under, so one assertion reads every shape. */
const NAME = 'answer';

type Props = Readonly<Record<string, unknown>>;

/** One entry's whole form contract, stated once and asserted four ways. */
interface FormCase {
  /** What the case is called in the test output. */
  readonly title: string;
  /** The registered tag. Every one of the ten appears at least once. */
  readonly tag: string;
  /** Props that make the entry renderable, with no answer in them. */
  readonly base: Props;
  /** The single prop that holds no answer. */
  readonly blank: Props;
  /**
   * What an unanswered entry mirrors: `null` for "no entry in the submitted
   * data at all", and `''` for the text-like entries that always have one.
   */
  readonly blankValue: string | null;
  /** The single prop that holds an answer. */
  readonly answered: Props;
  /** What an answered entry mirrors: a string, or the pairs of a FormData. */
  readonly answeredValue: string | readonly (readonly [string, string])[];
}

const CASES: readonly FormCase[] = [
  {
    title: 'text-input submits its text',
    tag: 'aui-text-input',
    base: { label: 'Work email' },
    blank: { value: '' },
    // Text-like entries always have an entry in the submitted data, exactly as
    // a native text input does: an empty box submits an empty string.
    blankValue: '',
    answered: { value: 'markus@markus41.io' },
    answeredValue: 'markus@markus41.io',
  },
  {
    title: 'number-input submits its number as a string',
    tag: 'aui-number-input',
    base: { label: 'Concurrent tasks', min: 1, max: 12 },
    blank: { value: Number.NaN },
    blankValue: null,
    answered: { value: 4 },
    answeredValue: '4',
  },
  {
    title: 'textarea submits its response',
    tag: 'aui-textarea',
    base: { label: 'Handoff notes' },
    blank: { value: '' },
    blankValue: '',
    answered: { value: 'The customer approved the sequence.' },
    answeredValue: 'The customer approved the sequence.',
  },
  {
    title: 'select submits the picked option value',
    tag: 'aui-select',
    base: {
      label: 'Region',
      options: [
        { value: 'eu', label: 'Europe' },
        { value: 'us', label: 'United States' },
      ],
    },
    blank: { value: '' },
    blankValue: null,
    answered: { value: 'eu' },
    answeredValue: 'eu',
  },
  {
    title: 'select submits one entry per pick when multiple',
    tag: 'aui-select',
    base: {
      label: 'Region',
      multiple: true,
      options: [
        { value: 'eu', label: 'Europe' },
        { value: 'us', label: 'United States' },
      ],
    },
    blank: { value: [] },
    blankValue: null,
    answered: { value: ['eu', 'us'] },
    answeredValue: [
      [NAME, 'eu'],
      [NAME, 'us'],
    ],
  },
  {
    title: 'checkbox submits on, or nothing at all',
    tag: 'aui-checkbox',
    base: { label: 'Include archived documents' },
    blank: { checked: false },
    blankValue: null,
    answered: { checked: true },
    answeredValue: 'on',
  },
  {
    title: 'radio-group submits the picked option value',
    tag: 'aui-radio-group',
    base: {
      label: 'Delivery plan',
      options: [
        { value: 'basic', label: 'Basic' },
        { value: 'pro', label: 'Pro' },
      ],
    },
    blank: { value: '' },
    blankValue: null,
    answered: { value: 'pro' },
    answeredValue: 'pro',
  },
  {
    title: 'toggle submits on, or nothing at all',
    tag: 'aui-toggle',
    base: { label: 'Broad context' },
    blank: { checked: false },
    blankValue: null,
    answered: { checked: true },
    answeredValue: 'on',
  },
  {
    title: 'slider submits the position as a string',
    tag: 'aui-slider',
    base: { label: 'Timeout', min: 0, max: 60 },
    blank: { value: Number.NaN },
    blankValue: null,
    answered: { value: 30 },
    answeredValue: '30',
  },
  {
    title: 'file-upload submits the chosen file names, never their bytes',
    tag: 'aui-file-upload',
    base: { label: 'Attach the report' },
    blank: { selectedFiles: [] },
    blankValue: null,
    answered: { selectedFiles: [{ id: 'f1', name: 'report.pdf' }] },
    answeredValue: [[NAME, 'report.pdf']],
  },
  {
    title: 'choice-row submits the chosen value',
    tag: 'aui-choice-row',
    base: {
      label: 'Tone',
      options: [
        { value: 'brief', label: 'Brief' },
        { value: 'full', label: 'Full' },
      ],
    },
    blank: { value: '' },
    blankValue: null,
    answered: { value: 'full' },
    answeredValue: 'full',
  },
  {
    title: 'choice-row submits one entry per chip when multiple',
    tag: 'aui-choice-row',
    base: {
      label: 'Tone',
      multiple: true,
      options: [
        { value: 'brief', label: 'Brief' },
        { value: 'full', label: 'Full' },
      ],
    },
    blank: { value: [] },
    blankValue: null,
    answered: { value: ['brief', 'full'] },
    answeredValue: [
      [NAME, 'brief'],
      [NAME, 'full'],
    ],
  },
];

/** The ten U-061 names, read off the table rather than restated beside it. */
const COVERED_TAGS = [...new Set(CASES.map((entry) => entry.tag))].sort();

interface Mounted {
  readonly element: HTMLElement & { updateComplete: Promise<unknown> };
  readonly internals: RecordedInternals;
}

async function mount(entry: FormCase, props: Props, required = false): Promise<Mounted> {
  const element = document.createElement(entry.tag) as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  Object.assign(element, entry.base, props);
  // `name` and `required` are read as content ATTRIBUTES: the form entry list
  // is built from attributes, so a property-only host would submit under an
  // empty key and never be required at all.
  element.setAttribute('name', NAME);
  if (required) element.setAttribute('required', '');
  document.body.append(element);
  await element.updateComplete;
  return { element, internals: internalsOf(element) };
}

async function set(mounted: Mounted, props: Props): Promise<void> {
  Object.assign(mounted.element, props);
  await mounted.element.updateComplete;
}

function expectValue(internals: RecordedInternals, expected: FormCase['answeredValue']): void {
  const actual = internals.lastFormValue;
  if (typeof expected === 'string') {
    expect(actual).toBe(expected);
    return;
  }
  expect(formDataPairs(actual)).toEqual(expected.map((pair) => [...pair]));
}

/** The one prop key each case answers with, for the reset assertion. */
function answerKey(entry: FormCase): string {
  const keys = Object.keys(entry.answered);
  if (keys[0] === undefined) throw new Error(`${entry.title} declares no answered prop`);
  return keys[0];
}

describe('form association (U-061)', () => {
  beforeAll(() => {
    // Proves the install is live for this file rather than assuming it: an
    // uninstalled fake would make every assertion below vacuously pass.
    expect(typeof document.createElement('div').attachInternals).toBe('function');
  });

  afterAll(() => {
    uninstall();
  });

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('covers exactly the ten catalog entries that hold an answer', () => {
    expect(COVERED_TAGS).toEqual([
      'aui-checkbox',
      'aui-choice-row',
      'aui-file-upload',
      'aui-number-input',
      'aui-radio-group',
      'aui-select',
      'aui-slider',
      'aui-text-input',
      'aui-textarea',
      'aui-toggle',
    ]);
  });

  it('names only tags the catalog actually declares', () => {
    const declared = new Set<string>(getCatalog().map((entry) => entry.tagName));
    expect(COVERED_TAGS.filter((tag) => !declared.has(tag))).toEqual([]);
  });

  for (const entry of CASES) {
    describe(entry.title, () => {
      it('declares itself form-associated to the browser', () => {
        const ctor = customElements.get(entry.tag) as (CustomElementConstructor & {
          formAssociated?: unknown;
        }) | undefined;
        expect(ctor?.formAssociated).toBe(true);
      });

      it('mirrors the value into the form on every change', async () => {
        const mounted = await mount(entry, entry.blank);
        expect(mounted.internals.lastFormValue).toBe(entry.blankValue);
        expect(mounted.internals.form).toBeNull();

        await set(mounted, entry.answered);
        expectValue(mounted.internals, entry.answeredValue);
      });

      it('reports valueMissing while required and empty, and clears it on an answer', async () => {
        const mounted = await mount(entry, entry.blank, true);
        const missing = mounted.internals.lastValidity;
        expect(missing?.flags.valueMissing).toBe(true);
        // The platform throws on a raised flag with no message, so the copy is
        // as much a part of the contract as the flag.
        expect(missing?.message.length ?? 0).toBeGreaterThan(0);

        await set(mounted, entry.answered);
        const answered = mounted.internals.lastValidity;
        expect(answered?.flags).toEqual({});
        expect(answered?.message).toBe('');
      });

      it('returns to the value it first rendered with on a form reset', async () => {
        const key = answerKey(entry);
        const mounted = await mount(entry, entry.answered);
        const initial = (mounted.element as unknown as Record<string, unknown>)[key];

        await set(mounted, entry.blank);
        expectValue(mounted.internals, entry.blankValue === null ? [] : entry.blankValue);

        (mounted.element as unknown as { formResetCallback: () => void }).formResetCallback();
        await mounted.element.updateComplete;
        expect((mounted.element as unknown as Record<string, unknown>)[key]).toEqual(initial);
        expectValue(mounted.internals, entry.answeredValue);
      });

      it('follows a disabled fieldset through formDisabledCallback', async () => {
        const mounted = await mount(entry, entry.answered);
        (mounted.element as unknown as { formDisabledCallback: (v: boolean) => void })
          .formDisabledCallback(true);
        await mounted.element.updateComplete;
        // Nine of the ten own a public `disabled`; radio-group has none -- being
        // out of action is a per-option fact there -- so the form's disabling
        // has to show up on the controls themselves.
        const own = (mounted.element as unknown as { disabled?: unknown }).disabled;
        const controls = [
          ...(mounted.element.shadowRoot?.querySelectorAll('input, select, textarea, button') ?? []),
        ];
        expect(own === true || controls.some((control) => control.hasAttribute('disabled'))).toBe(
          true,
        );
      });

      it('adopts a browser-restored value through formStateRestoreCallback', async () => {
        const mounted = await mount(entry, entry.blank);
        const restored = entry.answeredValue;
        if (typeof restored === 'string') {
          (mounted.element as unknown as { formStateRestoreCallback: (v: string) => void })
            .formStateRestoreCallback(restored);
        } else {
          const data = new FormData();
          for (const [key, value] of restored) data.append(key, value);
          (mounted.element as unknown as { formStateRestoreCallback: (v: FormData) => void })
            .formStateRestoreCallback(data);
        }
        await mounted.element.updateComplete;
        // file-upload is the one entry that cannot restore: a list of names is
        // not a list of identified files, and inventing ids for them would be
        // a claim it has no right to make.
        expectValue(
          mounted.internals,
          entry.tag === 'aui-file-upload' ? [] : entry.answeredValue,
        );
      });
    });
  }
});
