import { describe, it, expect, beforeEach } from 'vitest';
import './text-input.js';
import { TextInput as TextInputClass, TextInputEntry, type TextInput } from './text-input.js';

async function mount(props: Partial<TextInput> = {}): Promise<TextInput> {
  const el = document.createElement('aui-text-input') as TextInput;
  Object.assign(el, { label: 'Work email', value: '', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function inputOf(el: TextInput): HTMLInputElement {
  return el.shadowRoot?.querySelector<HTMLInputElement>('.input')!;
}

describe('TextInput element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('focuses its native input through the public custom-element focus contract', async () => {
    const el = await mount();
    el.focus();
    expect(el.shadowRoot?.activeElement).toBe(el.shadowRoot?.querySelector('.input'));
  });

  it('carries its own accessible name, because a wrapper"s label cannot cross a shadow boundary', async () => {
    const el = await mount({ label: 'Work email' });
    expect(inputOf(el).getAttribute('aria-label')).toBe('Work email');
  });

  it('shows the value it was given', async () => {
    const el = await mount({ value: 'markus@markus41.io' });
    expect(inputOf(el).value).toBe('markus@markus41.io');
  });

  it('forwards explicit identity and browser assistance to the inner input', async () => {
    const el = await mount({ inputId: 'trail-name', autocomplete: 'section-profile given-name', spellcheck: false });
    el.id = 'host-id';
    expect(inputOf(el).id).toBe('trail-name');
    expect(el.id).toBe('host-id');
    expect(inputOf(el).getAttribute('autocomplete')).toBe('section-profile given-name');
    expect(inputOf(el).spellcheck).toBe(false);
    el.setAttribute('spellcheck', 'true');
    await el.updateComplete;
    expect(inputOf(el).spellcheck).toBe(true);
    el.setAttribute('spellcheck', 'false');
    await el.updateComplete;
    expect(inputOf(el).spellcheck).toBe(false);
    el.inputId = '';
    el.autocomplete = '';
    await el.updateComplete;
    expect(inputOf(el).hasAttribute('id')).toBe(false);
    expect(inputOf(el).hasAttribute('autocomplete')).toBe(false);
  });

  it('drops invalid native metadata on controlled assignment', async () => {
    const el = await mount({ inputId: 'bad id', describedBy: '<script>', autocomplete: 'name" onclick="run()' });
    expect(el.inputId).toBe('');
    expect(el.describedBy).toBe('');
    expect(el.autocomplete).toBe('');
  });

  it('uses native search semantics when requested and text semantics by default', async () => {
    const search = await mount({ type: 'search' });
    expect(inputOf(search).type).toBe('search');
    expect(search.getAttribute('type')).toBe('search');

    const plain = await mount();
    expect(inputOf(plain).type).toBe('text');
    expect(plain.getAttribute('type')).toBe('text');
  });

  it('normalizes unsupported input modes to text before they reach the native control', async () => {
    const el = await mount({ type: 'file' as TextInput['type'] });
    expect(el.type).toBe('text');
    expect(el.getAttribute('type')).toBe('text');
    expect(inputOf(el).type).toBe('text');

    el.setAttribute('type', 'submit');
    await el.updateComplete;
    expect(el.type).toBe('text');
    expect(el.getAttribute('type')).toBe('text');
    expect(inputOf(el).type).toBe('text');
  });

  it('follows the value the host sets, even after a person has typed', async () => {
    // The property binding is the point: bound as an attribute, `value` would
    // only be the input"s DEFAULT, and a host correcting the value after an
    // edit would silently fail to change what is on screen.
    const el = await mount({ value: 'first' });
    const input = inputOf(el);
    input.value = 'typed by hand';
    el.value = 'second';
    await el.updateComplete;
    expect(inputOf(el).value).toBe('second');
  });

  it('reports what was typed, and holds it', async () => {
    const el = await mount({ value: '' });
    const detail: unknown[] = [];
    el.addEventListener('aui-input-changed', (event) => detail.push((event as CustomEvent).detail));

    const input = inputOf(el);
    input.value = 'markus@markus41.io';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(el.value).toBe('markus@markus41.io');
    expect(detail).toEqual([{ value: 'markus@markus41.io' }]);
  });

  it('honors synchronous host rejection even when the accepted value has not changed', async () => {
    const el = await mount({ value: 'accepted' });
    el.addEventListener('aui-input-changed', () => { el.value = 'accepted'; });
    inputOf(el).value = 'rejected';
    inputOf(el).dispatchEvent(new Event('input'));
    await el.updateComplete;
    expect(inputOf(el).value).toBe('accepted');
  });

  it('requests commit separately from live input and suppresses the trailing change', async () => {
    const el = await mount({ value: 'accepted' });
    const seen: unknown[] = [];
    el.addEventListener('aui-input-commit-requested', (event) => seen.push((event as CustomEvent).detail));
    const input = inputOf(el);
    input.value = 'draft';
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    input.dispatchEvent(enter);
    input.dispatchEvent(new Event('change'));
    expect(enter.defaultPrevented).toBe(true);
    expect(seen).toEqual([{ value: 'draft', reason: 'enter' }]);
    expect(el.value).toBe('accepted');
    input.value = 'new draft';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    expect(seen).toEqual([{ value: 'draft', reason: 'enter' }, { value: 'new draft', reason: 'change' }]);
  });

  it('requests cancellation without accepting or reverting the value', async () => {
    const el = await mount({ value: 'draft' });
    const seen: unknown[] = [];
    el.addEventListener('aui-input-cancel-requested', (event) => seen.push((event as CustomEvent).detail));
    el.addEventListener('aui-input-commit-requested', () => seen.push('unexpected commit'));
    const escape = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    inputOf(el).dispatchEvent(escape);
    inputOf(el).dispatchEvent(new Event('change'));
    expect(escape.defaultPrevented).toBe(true);
    expect(seen).toEqual([{ value: 'draft', reason: 'escape' }]);
    expect(el.value).toBe('draft');
  });

  it('ignores IME keys, composition changes and key repeat', async () => {
    const el = await mount();
    const seen: Event[] = [];
    el.addEventListener('aui-input-commit-requested', (event) => seen.push(event));
    el.addEventListener('aui-input-cancel-requested', (event) => seen.push(event));
    const input = inputOf(el);
    input.dispatchEvent(new Event('compositionstart'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    input.dispatchEvent(new Event('change'));
    input.dispatchEvent(new Event('compositionend'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229 }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true }));
    expect(seen).toEqual([]);
  });

  it.each([{ disabled: true }, { readOnly: true }, { state: 'streaming' as const }, { state: 'loading' as const }])(
    'refuses edit requests from unavailable controls: %j', async (props) => {
      const el = await mount({ value: 'accepted', ...props });
      const seen: Event[] = [];
      for (const name of ['aui-input-changed', 'aui-input-commit-requested', 'aui-input-cancel-requested']) {
        el.addEventListener(name, (event) => seen.push(event));
      }
      const input = inputOf(el);
      input.value = 'draft';
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(seen).toEqual([]);
      expect(el.value).toBe('accepted');
    },
  );

  it('reports the change beyond its own shadow root, where a host can hear it', async () => {
    const el = await mount();
    const heard: unknown[] = [];
    document.body.addEventListener('aui-input-changed', (event) =>
      heard.push((event as CustomEvent).detail),
    );
    const input = inputOf(el);
    input.value = 'x';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(heard).toEqual([{ value: 'x' }]);
  });

  it('announces a rejected value as aria-invalid, and drops it when the value is accepted', async () => {
    const el = await mount({ invalid: true });
    expect(inputOf(el).getAttribute('aria-invalid')).toBe('true');

    el.invalid = false;
    await el.updateComplete;
    expect(inputOf(el).hasAttribute('aria-invalid')).toBe(false);
  });

  it('takes disabled and readonly from the two separate things they mean', async () => {
    const off = await mount({ disabled: true });
    expect(inputOf(off).disabled).toBe(true);

    const frozen = await mount({ readOnly: true });
    // Read-only is still focusable and still copies — that is the whole
    // difference, and binding both to `disabled` would erase it.
    expect(inputOf(frozen).hasAttribute('readonly')).toBe(true);
    expect(inputOf(frozen).disabled).toBe(false);
  });

  it('carries a length limit only when there is one', async () => {
    const capped = await mount({ maxlength: 120 });
    expect(capped.shadowRoot?.querySelector('.input')?.getAttribute('maxlength')).toBe('120');

    // 0 means unlimited. Written through as maxlength="0" it would mean the
    // opposite of unlimited: a box nothing can be typed into.
    const uncapped = await mount({ maxlength: 0 });
    expect(uncapped.shadowRoot?.querySelector('.input')?.hasAttribute('maxlength')).toBe(false);
  });

  it('omits the placeholder attribute rather than rendering an empty example', async () => {
    const shown = await mount({ placeholder: 'name@company.com' });
    expect(inputOf(shown).getAttribute('placeholder')).toBe('name@company.com');

    const bare = await mount({ placeholder: '' });
    expect(inputOf(bare).hasAttribute('placeholder')).toBe(false);
  });

  it('offers both addon ends INSIDE the box, whether or not anything is projected', async () => {
    const el = await mount();
    const leading = el.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="leading"]');
    const trailing = el.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="trailing"]');
    expect(leading).not.toBeNull();
    expect(trailing).not.toBeNull();
    // Inside the bordered container, not siblings of it — that is the whole
    // difference between an icon in the field and an icon next to it.
    const root = el.shadowRoot?.querySelector('.root');
    expect(root?.contains(leading!)).toBe(true);
    expect(root?.contains(trailing!)).toBe(true);
  });

  it('assigns projected addons to the end they asked for', async () => {
    const el = await mount();
    const icon = document.createElement('span');
    icon.slot = 'leading';
    icon.textContent = 'search';
    const hint = document.createElement('kbd');
    hint.slot = 'trailing';
    hint.textContent = 'Ctrl K';
    el.append(icon, hint);
    await el.updateComplete;

    const assigned = (name: string) =>
      el.shadowRoot
        ?.querySelector<HTMLSlotElement>(`slot[name="${name}"]`)
        ?.assignedElements()
        .map((node) => node.textContent);
    expect(assigned('leading')).toEqual(['search']);
    expect(assigned('trailing')).toEqual(['Ctrl K']);
  });

  it('draws the filled variant as a fill with no edge, and says so on the host', async () => {
    // Reflected, so the stylesheet can select it — and so a host can see which
    // treatment it got without reading a property.
    const filled = await mount({ variant: 'filled' });
    expect(filled.getAttribute('variant')).toBe('filled');

    const plain = await mount();
    expect(plain.variant).toBe('default');
    expect(plain.getAttribute('variant')).toBe('default');
  });

  it('paints every state on the object rather than on the input alone', () => {
    // The addons live inside the border, so a rule that still targeted
    // `.input` would ring, tint or dim the text and leave the icon beside it
    // untouched — the exact seam that makes a field read as two objects.
    //
    // Read from the class's own `styles` rather than a mounted `<style>` tag —
    // the element adopts a constructable stylesheet wherever the platform has
    // one, so the tag is empty and an assertion against it would pass by
    // finding nothing rather than by finding the rule.
    const css = (TextInputClass.styles as unknown as { cssText: string }[]).at(-1)!.cssText;
    for (const rule of [
      '.root:has(.input:focus-visible)',
      ".root:has(.input[aria-invalid='true'])",
      '.root:has(.input:disabled)',
      '.root:has(.input:read-only:enabled)',
    ]) {
      expect(css, `${rule} is not on the object`).toContain(rule);
    }
  });

  it('shows the designed state instead of the box when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.input')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('keeps the known control mounted but inert under transient status overlays', async () => {
    for (const state of ['loading', 'streaming'] as const) {
      const el = await mount({ state, value: 'known value' });
      const input = inputOf(el);
      const root = el.shadowRoot?.querySelector<HTMLElement>('.root');
      const leading = el.shadowRoot?.querySelector<HTMLElement>('.leading');
      const trailing = el.shadowRoot?.querySelector<HTMLElement>('.trailing');
      const status = el.shadowRoot?.querySelector<HTMLElement>(`.state[data-kind="${state}"]`);

      expect(input, el.shadowRoot?.innerHTML).not.toBeNull();
      expect(input.value).toBe('known value');
      expect(input.disabled).toBe(true);
      expect(input.getAttribute('aria-hidden')).toBe('true');
      expect(root?.getAttribute('aria-busy')).toBe('true');
      expect(leading?.hasAttribute('inert')).toBe(true);
      expect(trailing?.hasAttribute('inert')).toBe(true);
      // U-018: the block carries no role; the polite channel below announces.
      expect(status?.hasAttribute('role')).toBe(false);
      expect(status?.textContent?.trim()).toBeTruthy();
      expect(el.shadowRoot?.querySelector('.surface-live-region')?.getAttribute('role')).toBe('status');
      expect(el.shadowRoot?.querySelector('.surface-live-region')?.textContent).toBe('');
      el.remove();
    }
  });

  it('pins transient status copy over the resolved control box', () => {
    const css = (TextInputClass.styles as unknown as { cssText: string }[]).at(-1)!.cssText;
    expect(css).toContain(".state[data-kind='loading']");
    expect(css).toContain(".state[data-kind='streaming']");
    expect(css).toContain('position: absolute');
    expect(css).toContain('inset: 0');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'typing' as TextInput['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('TextInput entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(TextInputEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(TextInputEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits', () => {
    expect(TextInputEntry.parts).toEqual(['root', 'leading', 'input', 'trailing', 'state', 'state-glyph', 'state-action']);
  });

  it('reports a value and never a decision', () => {
    // An answer widget may own its control; a consent gate may not. What this
    // emits is text, with nothing in it that could authorise anything.
    expect(Object.keys(TextInputEntry.events)).toEqual(['InputChanged', 'CommitRequested', 'CancelRequested']);
    expect(Object.keys(TextInputEntry.events.InputChanged!.detail.shape)).toEqual(['value']);
    expect(TextInputEntry.events.CommitRequested.detail.parse({ value: 'draft', reason: 'enter' })).toEqual({ value: 'draft', reason: 'enter' });
    expect(TextInputEntry.events.CancelRequested.detail.parse({ value: 'draft', reason: 'escape' })).toEqual({ value: 'draft', reason: 'escape' });
  });

  it('projects the host"s own addons into the two ends of the box', () => {
    expect(TextInputEntry.acceptsChildren).toBe(true);
  });

  it('adds the addon slots WITHOUT breaking a payload that already validated', () => {
    // `aui://agent-ui/v1` is additive-only: catalog-compatibility rejects a
    // removed prop, a rename, or an optional prop turned required. Asserted
    // here as well, at the definition site, because that guard compares
    // against a committed snapshot and only says so once the snapshot is
    // regenerated — this says it the moment the shape changes.
    const shape = TextInputEntry.props.shape;
    const shippedBefore = [
      'value',
      'label',
      'placeholder',
      'disabled',
      'readOnly',
      'invalid',
      'maxlength',
      'state',
    ] as const;
    for (const prop of shippedBefore) {
      expect(shape[prop], `${prop} was removed or renamed`).toBeDefined();
    }
    // Everything new is optional, so a payload written against the previous
    // shape still parses unchanged.
    const added = Object.keys(shape).filter(
      (prop) => !(shippedBefore as readonly string[]).includes(prop),
    );
    expect(added).toEqual(['inputId', 'describedBy', 'autocomplete', 'spellcheck', 'type', 'variant']);
    for (const prop of added) {
      expect(shape[prop]!.isOptional(), `${prop} is new and required`).toBe(true);
    }
    expect(TextInputEntry.props.parse({ value: 'markus@markus41.io', label: 'Work email', state: 'ready' }))
      .toEqual({ value: 'markus@markus41.io', label: 'Work email', state: 'ready' });
  });

  it.each([
    { inputId: 'two ids' }, { inputId: 'x'.repeat(129) },
    { describedBy: 'ok <script>' }, { describedBy: Array(17).fill('help').join(' ') },
    { autocomplete: '<script>' }, { autocomplete: 'x'.repeat(257) }, { spellcheck: 'false' },
  ])('rejects unsafe or unbounded native metadata in declarative props: %j', (metadata) => {
    expect(TextInputEntry.props.safeParse({ value: '', label: 'Name', state: 'ready', ...metadata }).success).toBe(false);
  });

  it('derives the generated consumer property from a closed text-like vocabulary', () => {
    const typeProperty = TextInputEntry.elementProperties.find(({ name }) => name === 'type');
    expect(typeProperty).toEqual({ name: 'type', kind: 'string' });
    expect(TextInputEntry.props.parse({
      value: 'query',
      label: 'Search trails',
      type: 'search',
      state: 'ready',
    })).toMatchObject({ type: 'search' });
    expect(TextInputEntry.props.safeParse({
      value: '',
      label: 'Unsafe',
      type: 'file',
      state: 'ready',
    }).success).toBe(false);
  });
});

/**
 * The designed states carry SHAPE, not only words: a mark per state, read from
 * the DOM this component actually renders.
 */
describe('TextInput designed-state shape', () => {
  it('draws one bar while loading, because the box holds one line', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-block, .sk-circle').length).toBe(0);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the box on screen under the loading mark rather than replacing it', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.input')).not.toBeNull();
  });

  it('shows the live indicator while streaming, over the box it belongs to', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.input')).not.toBeNull();
  });

  it('marks offline stale and takes the box away, since what was typed is not saved', async () => {
    const el = await mount({ state: 'offline', value: 'half typed' });
    expect(el.shadowRoot?.querySelector('.state-stale')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.input')).toBeNull();
  });
});
