import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './rich-composer.js';
import { RichComposer as RichComposerClass, RichComposerEntry, type RichComposer } from './rich-composer.js';

async function mount(props: Partial<RichComposer> = {}): Promise<RichComposer> {
  const el = document.createElement('aui-rich-composer') as RichComposer;
  Object.assign(el, { html: '', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function fieldOf(el: RichComposer): HTMLDivElement {
  return el.shadowRoot?.querySelector<HTMLDivElement>('.field')!;
}

function toolsOf(el: RichComposer): HTMLButtonElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.toolbar .tool')];
}

function pressKey(target: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function paste(el: RichComposer, text: string): ClipboardEvent {
  const event = new Event('paste', { bubbles: true, composed: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
  fieldOf(el).dispatchEvent(event);
  return event;
}

function drop(el: RichComposer, text: string): DragEvent {
  const event = new Event('drop', { bubbles: true, composed: true, cancelable: true }) as DragEvent;
  Object.defineProperty(event, 'dataTransfer', { value: { getData: () => text } });
  fieldOf(el).dispatchEvent(event);
  return event;
}

function changes(el: RichComposer): unknown[] {
  const heard: unknown[] = [];
  el.addEventListener('aui-rich-composer-changed', (event) => heard.push((event as CustomEvent).detail));
  return heard;
}

function submissions(el: RichComposer): unknown[] {
  const heard: unknown[] = [];
  el.addEventListener('aui-rich-composer-submitted', (event) => heard.push((event as CustomEvent).detail));
  return heard;
}

describe('RichComposer element', () => {
  let execCommand: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.body.innerHTML = '';
    // happy-dom (this project's default test environment) implements neither
    // API at all — `typeof document.execCommand` is `undefined`, which the
    // component's own `run()`/`queryState()` seams already treat as "no
    // formatting API here" and no-op safely (proven below). Stubbing it here
    // is what lets the formatting/link/paste tests observe what the
    // component ASKS the platform to do, exactly the seam the task calls for.
    execCommand = vi.fn(() => true);
    (document as unknown as { execCommand: typeof execCommand }).execCommand = execCommand;
  });

  afterEach(() => {
    delete (document as unknown as { execCommand?: unknown }).execCommand;
    delete (document as unknown as { queryCommandState?: unknown }).queryCommandState;
  });

  it('seeds the field with the html it was given', async () => {
    const el = await mount({ html: '<p>hello</p>' });
    expect(fieldOf(el).innerHTML).toBe('<p>hello</p>');
  });

  it('focuses the real editing control through the public element contract', async () => {
    const el = await mount();
    el.focus();
    expect(el.shadowRoot?.activeElement).toBe(fieldOf(el));
  });

  it('rejects a captured insertion point after an in-place draft edit', async () => {
    const el = await mount({ label: 'Draft', html: '<p>hello</p>' });
    const capture = el.captureInsertionPoint();
    expect(capture).not.toBeNull();
    const field = fieldOf(el);
    field.querySelector('p')?.append('!');
    field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(capture?.('@Casey')).toBe(false);
    expect(execCommand).not.toHaveBeenCalledWith('insertText', false, '@Casey');
  });

  it('restores a capture only once', async () => {
    const el = await mount({ label: 'Draft', html: '<p>hello</p>' });
    const capture = el.captureInsertionPoint();
    expect(capture?.()).toBe(true);
    expect(capture?.('@Casey')).toBe(false);
  });

  it('does not focus a disabled draft', async () => {
    const el = await mount({ disabled: true });
    el.focus();
    expect(el.shadowRoot?.activeElement).toBeNull();
  });

  // ---------------------------------------------------------------------
  // The controlled `html` prop: reseeds on a genuine host replacement,
  // leaves the DOM alone when the host is only echoing what was reported.
  // ---------------------------------------------------------------------

  it('reseeds the field when the host replaces the draft with something new', async () => {
    const el = await mount({ html: '<p>first</p>' });
    el.html = '<p>restored from storage</p>';
    await el.updateComplete;
    expect(fieldOf(el).innerHTML).toBe('<p>restored from storage</p>');
  });

  it('leaves an in-progress edit alone when the host only echoes what was just reported', async () => {
    const el = await mount({ html: '<p>first</p>' });
    fieldOf(el).innerHTML = '<p>first draft, half typed</p>';
    fieldOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    // A controlled host round-trips exactly what it was just told.
    el.html = '<p>first draft, half typed</p>';
    await el.updateComplete;

    expect(fieldOf(el).innerHTML).toBe('<p>first draft, half typed</p>');
  });

  it('survives an arrival-state transition that recreates the field node', async () => {
    const el = await mount({ html: '<p>kept across states</p>' });
    el.state = 'streaming';
    await el.updateComplete;
    el.state = 'ready';
    await el.updateComplete;
    expect(fieldOf(el).innerHTML).toBe('<p>kept across states</p>');
  });

  // ---------------------------------------------------------------------
  // Live edits.
  // ---------------------------------------------------------------------

  it('reports every edit live, with the visible (non-markup) length', async () => {
    const el = await mount();
    const heard = changes(el);
    fieldOf(el).innerHTML = '<p>hi <b>there</b></p>';
    fieldOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(heard).toEqual([{ html: '<p>hi <b>there</b></p>', visibleLength: 8 }]);
  });

  it('renames a stray block wrapper to a paragraph, keeping its own line', async () => {
    // A bare `<div>` carries a line boundary the way `<p>` does. Unwrapping
    // it straight to text would weld two paragraphs a person deliberately
    // separated back into one running line — proven directly below.
    const el = await mount();
    fieldOf(el).innerHTML = '<div>stray wrapper</div>';
    fieldOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(fieldOf(el).innerHTML).toBe('<p>stray wrapper</p>');
  });

  it('unwraps a stray inline element, keeping its text', async () => {
    const el = await mount();
    fieldOf(el).innerHTML = '<span>stray span</span>';
    fieldOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(fieldOf(el).innerHTML).toBe('stray span');
  });

  it('never welds two paragraph breaks into one line when cleaning stray block wrappers', async () => {
    // The failure this whole cleanup pass exists to prevent: Chromium wraps
    // a bare Enter's new line in a `<div>` when `defaultParagraphSeparator`
    // has not been set (or on a runtime that ignores it), and a naive
    // unwrap-to-text pass would flatten "a" and "b" onto a single line.
    const el = await mount();
    fieldOf(el).innerHTML = '<div>a</div><div>b</div>';
    fieldOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(fieldOf(el).innerHTML).toBe('<p>a</p><p>b</p>');
  });

  it('turns a stray horizontal rule into a line break rather than dropping its boundary', async () => {
    const el = await mount();
    fieldOf(el).innerHTML = '<p>a</p><hr><p>b</p>';
    fieldOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(fieldOf(el).innerHTML).toBe('<p>a</p><br><p>b</p>');
  });

  it('cleans a foreign element nested inside another foreign element', async () => {
    const el = await mount();
    fieldOf(el).innerHTML = '<div><span>x</span></div>';
    fieldOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(fieldOf(el).innerHTML).toBe('<p>x</p>');
  });

  it('sets the paragraph separator on the platform once the field attaches', async () => {
    await mount();
    expect(execCommand).toHaveBeenCalledWith('defaultParagraphSeparator', false, 'p');
  });

  it('drops edits while disabled', async () => {
    const el = await mount({ html: '<p>held</p>', disabled: true });
    const heard = changes(el);
    fieldOf(el).innerHTML = '<p>injected</p>';
    fieldOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(heard).toEqual([]);
  });

  // ---------------------------------------------------------------------
  // Ctrl+Enter / Cmd+Enter submit; plain Enter is left to the browser.
  // ---------------------------------------------------------------------

  it('submits on Ctrl+Enter and prevents its default', async () => {
    const el = await mount({ html: '<p>ship it</p>' });
    const heard = submissions(el);
    const event = pressKey(fieldOf(el), { key: 'Enter', ctrlKey: true });
    expect(heard).toEqual([{ html: '<p>ship it</p>', visibleLength: 7 }]);
    expect(event.defaultPrevented).toBe(true);
  });

  it('submits on Cmd+Enter (metaKey) the same way', async () => {
    const el = await mount({ html: '<p>ship it</p>' });
    const heard = submissions(el);
    const event = pressKey(fieldOf(el), { key: 'Enter', metaKey: true });
    expect(heard).toHaveLength(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('leaves plain Enter to the browser — a rich draft needs paragraph breaks', async () => {
    const el = await mount({ html: '<p>first line</p>' });
    const heard = submissions(el);
    const event = pressKey(fieldOf(el), { key: 'Enter' });
    expect(heard).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('does not submit a Ctrl+Enter that is confirming an IME candidate', async () => {
    const el = await mount({ html: '<p>にほんご</p>' });
    const heard = submissions(el);
    const event = pressKey(fieldOf(el), { key: 'Enter', ctrlKey: true, isComposing: true });
    expect(heard).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('ignores every other key', async () => {
    const el = await mount({ html: '<p>ship it</p>' });
    const heard = submissions(el);
    const event = pressKey(fieldOf(el), { key: 'a' });
    expect(heard).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('does not clear the draft after submit — the host owns it', async () => {
    const el = await mount({ html: '<p>ship it</p>' });
    pressKey(fieldOf(el), { key: 'Enter', ctrlKey: true });
    await el.updateComplete;
    expect(fieldOf(el).innerHTML).toBe('<p>ship it</p>');
  });

  it('drops Ctrl+Enter while busy or disabled, but still prevents the default', async () => {
    const busy = await mount({ html: '<p>x</p>', busy: true });
    const busyHeard = submissions(busy);
    const busyEvent = pressKey(fieldOf(busy), { key: 'Enter', ctrlKey: true });
    expect(busyHeard).toEqual([]);
    expect(busyEvent.defaultPrevented).toBe(true);

    const disabled = await mount({ html: '<p>x</p>', disabled: true });
    const disabledHeard = submissions(disabled);
    pressKey(fieldOf(disabled), { key: 'Enter', ctrlKey: true });
    expect(disabledHeard).toEqual([]);
  });

  // ---------------------------------------------------------------------
  // Paste and drop: text only, never markup — the whole sanitising story.
  // ---------------------------------------------------------------------

  it('pastes as plain text through the one formatting seam, never as markup', async () => {
    const el = await mount();
    const event = paste(el, '<img src=x onerror=alert(1)>not markup');
    expect(event.defaultPrevented).toBe(true);
    expect(execCommand).toHaveBeenCalledWith('insertText', false, '<img src=x onerror=alert(1)>not markup');
    expect(execCommand).not.toHaveBeenCalledWith('insertHTML', expect.anything(), expect.anything());
  });

  it('drops content dragged in as plain text the same way', async () => {
    const el = await mount();
    const event = drop(el, 'dragged text');
    expect(event.defaultPrevented).toBe(true);
    expect(execCommand).toHaveBeenCalledWith('insertText', false, 'dragged text');
  });

  it('truncates a paste to the room left under the visible-length cap', async () => {
    const el = await mount({ html: '', maxVisibleLength: 5 });
    fieldOf(el).textContent = 'abc';
    paste(el, 'defghij');
    expect(execCommand).toHaveBeenCalledWith('insertText', false, 'de');
  });

  it('drops a paste entirely once the cap already leaves no room', async () => {
    const el = await mount({ maxVisibleLength: 3 });
    fieldOf(el).textContent = 'abc';
    paste(el, 'more');
    expect(execCommand).not.toHaveBeenCalledWith('insertText', expect.anything(), expect.anything());
  });

  it('does not paste while disabled', async () => {
    const el = await mount({ disabled: true });
    execCommand.mockClear(); // drop the mount-time defaultParagraphSeparator call
    const event = paste(el, 'anything');
    expect(event.defaultPrevented).toBe(false);
    expect(execCommand).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------
  // Toolbar: five tools, one WAI-ARIA roving tab stop.
  // ---------------------------------------------------------------------

  it('keeps exactly one toolbar tool in the tab order', async () => {
    const el = await mount();
    const tools = toolsOf(el);
    expect(tools).toHaveLength(5);
    expect(tools.filter((tool) => tool.tabIndex === 0)).toHaveLength(1);
    expect(tools.filter((tool) => tool.tabIndex === -1)).toHaveLength(4);
  });

  it('moves the roving tab stop with the arrow keys', async () => {
    const el = await mount();
    const toolbar = el.shadowRoot!.querySelector('.toolbar')!;
    pressKey(toolbar, { key: 'ArrowRight' });
    await el.updateComplete;
    expect(toolsOf(el).map((tool) => tool.tabIndex)).toEqual([-1, 0, -1, -1, -1]);
    pressKey(toolbar, { key: 'End' });
    await el.updateComplete;
    expect(toolsOf(el).map((tool) => tool.tabIndex)).toEqual([-1, -1, -1, -1, 0]);
    pressKey(toolbar, { key: 'Home' });
    await el.updateComplete;
    expect(toolsOf(el).map((tool) => tool.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it('toggles bold and asks the platform to apply it', async () => {
    const el = await mount({ html: '<p>hi</p>' });
    toolsOf(el)[0]!.click();
    await el.updateComplete;
    expect(execCommand).toHaveBeenCalledWith('bold', false, undefined);
    expect(toolsOf(el)[0]!.getAttribute('aria-pressed')).toBe('true');
  });

  it('reflects a live queryCommandState answer over its own blind toggle', async () => {
    (document as unknown as { queryCommandState: (c: string) => boolean }).queryCommandState = () => false;
    const el = await mount({ html: '<p>hi</p>' });
    toolsOf(el)[0]!.click();
    await el.updateComplete;
    // The platform says "not bold" even though a press happened; the
    // reflected answer wins over a blind flip so the tool never lies about
    // a selection it can actually ask about.
    expect(toolsOf(el)[0]!.getAttribute('aria-pressed')).toBe('false');
  });

  // ---------------------------------------------------------------------
  // The link sub-panel.
  // ---------------------------------------------------------------------

  it('opens the link panel from the fifth tool', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.link-panel')).toBeNull();
    toolsOf(el)[4]!.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.link-panel')).not.toBeNull();
    expect(toolsOf(el)[4]!.getAttribute('aria-expanded')).toBe('true');
  });

  it('refuses an address that is not https or mailto', async () => {
    const el = await mount();
    toolsOf(el)[4]!.click();
    await el.updateComplete;
    const field = el.shadowRoot!.querySelector<HTMLInputElement>('.link-field')!;
    field.value = 'javascript:alert(1)';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    el.shadowRoot!.querySelector<HTMLButtonElement>('.link-apply')!.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.link-problem')?.getAttribute('role')).toBe('status');
    expect(execCommand).not.toHaveBeenCalledWith('createLink', expect.anything(), expect.anything());
  });

  it('accepts an https address and closes the panel', async () => {
    const el = await mount();
    toolsOf(el)[4]!.click();
    await el.updateComplete;
    const field = el.shadowRoot!.querySelector<HTMLInputElement>('.link-field')!;
    field.value = 'https://example.com/';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    el.shadowRoot!.querySelector<HTMLButtonElement>('.link-apply')!.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.link-panel')).toBeNull();
  });

  it('cancels the link panel without touching the draft', async () => {
    const el = await mount();
    execCommand.mockClear(); // drop the mount-time defaultParagraphSeparator call
    toolsOf(el)[4]!.click();
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('.link-cancel')!.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.link-panel')).toBeNull();
    expect(execCommand).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------
  // The count line: informative, never a live region.
  // ---------------------------------------------------------------------

  it('describes the field with the count line only when there is one', async () => {
    const shown = await mount({ countCopy: '3 of 4,000 characters' });
    expect(fieldOf(shown).getAttribute('aria-describedby')).toBe('rc-count');
    expect(shown.shadowRoot?.querySelector('.count')?.hasAttribute('hidden')).toBe(false);

    const bare = await mount({ countCopy: '' });
    expect(fieldOf(bare).hasAttribute('aria-describedby')).toBe(false);
    expect(bare.shadowRoot?.querySelector('.count')?.hasAttribute('hidden')).toBe(true);
  });

  it('announces the shortcut it actually implements', async () => {
    const el = await mount();
    expect(fieldOf(el).getAttribute('aria-keyshortcuts')).toBe('Control+Enter');
  });

  // ---------------------------------------------------------------------
  // States.
  // ---------------------------------------------------------------------

  it('shows the designed state instead of the box when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.field')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('refuses to render a box nobody can name', async () => {
    const el = await mount({ label: '  ' });
    expect(el.shadowRoot?.querySelector('.field')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('caps its growth in the stylesheet and scrolls inside itself', () => {
    const sheet = (RichComposerClass.styles as unknown as { cssText: string }[]).at(-1)!.cssText;
    expect(sheet).toMatch(/max-block-size:\s*calc\(var\(--aui-space-6/);
    expect(sheet).toMatch(/overflow-y:\s*auto/);
  });
});

describe('RichComposer entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(RichComposerEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(RichComposerEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('reports a live edit distinctly from a commit — the issue-256 gap, avoided by construction', () => {
    expect(Object.keys(RichComposerEntry.events).sort()).toEqual(['Changed', 'Submitted']);
    expect(RichComposerEntry.events.Changed!.browserName).not.toBe(RichComposerEntry.events.Submitted!.browserName);
  });

  it('names its events distinctly from every other composer in the catalog', async () => {
    const { PromptComposerEntry } = await import('../prompt-composer/prompt-composer.js');
    expect(RichComposerEntry.events.Changed!.browserName).not.toBe(PromptComposerEntry.events.InputChanged!.browserName);
    expect(RichComposerEntry.events.Submitted!.browserName).not.toBe(PromptComposerEntry.events.Submitted!.browserName);
  });

  it('publishes the toolbar slot as the host"s parity hook, and no built-in send control', () => {
    expect(RichComposerEntry.slots).toEqual([expect.objectContaining({ name: 'toolbar' })]);
  });

  it('declares exactly the parts it emits', () => {
    expect(RichComposerEntry.parts).toEqual([
      'root',
      'toolbar',
      'tool',
      'field',
      'count',
      'state',
      'state-glyph',
      'state-action',
    ]);
  });
});
