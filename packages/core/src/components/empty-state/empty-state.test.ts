import { describe, it, expect, beforeEach } from 'vitest';
import './empty-state.js';
import { EmptyStateEntry, type EmptyState } from './empty-state.js';

async function mount(props: Partial<EmptyState> = {}): Promise<EmptyState> {
  const el = document.createElement('aui-empty-state') as EmptyState;
  Object.assign(el, { title: 'No documents in this workspace yet', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: EmptyState, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

function action(el: EmptyState): HTMLButtonElement | null {
  return el.shadowRoot?.querySelector<HTMLButtonElement>('.action') ?? null;
}

describe('EmptyState element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('names what is absent, why, and the one thing to do about it', async () => {
    const el = await mount({
      detail: 'Documents you add appear here, newest first.',
      actionLabel: 'Add a document',
    });
    expect(text(el, '.title')).toBe('No documents in this workspace yet');
    expect(text(el, '.detail')).toBe('Documents you add appear here, newest first.');
    expect(action(el)?.textContent?.trim()).toBe('Add a document');
  });

  it('reports that the invitation was taken up', async () => {
    const el = await mount({ actionLabel: 'Add a document' });
    const detail: unknown[] = [];
    el.addEventListener('aui-empty-state-action-activated', (event) =>
      detail.push((event as CustomEvent).detail),
    );
    action(el)?.click();
    await el.updateComplete;
    expect(detail).toEqual([{ actionLabel: 'Add a document' }]);
  });

  it('uses a native non-submit button inside a host form', async () => {
    const form = document.createElement('form');
    const el = document.createElement('aui-empty-state') as EmptyState;
    Object.assign(el, { title: 'No documents yet', actionLabel: 'Add a document' });
    let submissions = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submissions += 1;
    });
    form.append(el);
    document.body.append(form);
    await el.updateComplete;

    expect(action(el)?.type).toBe('button');
    action(el)?.click();
    expect(submissions).toBe(0);
  });

  it('uses native disabled state and blocks synthetic activation too', async () => {
    const el = await mount({ actionLabel: 'Add a document', disabled: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-empty-state-action-activated', (event) =>
      seen.push((event as CustomEvent).detail),
    );
    const button = action(el);
    expect(button?.disabled).toBe(true);
    button?.click();
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(seen).toEqual([]);
  });

  it('keeps action focus when the host updates visible copy', async () => {
    const el = await mount({ actionLabel: 'Add a document' });
    const button = action(el);
    button?.focus();

    el.actionLabel = 'Create the first document';
    await el.updateComplete;

    expect(action(el)).toBe(button);
    expect(el.shadowRoot?.activeElement).toBe(button);
    expect(button?.textContent?.trim()).toBe('Create the first document');
  });

  it('omits the action from the DOM when there is none, rather than hiding it', async () => {
    // A `[hidden]` button is still a button to every focusable-element query,
    // and one with no label is a control a keyboard user can reach and cannot
    // identify — the exact failure tools/guards/keyboard.test.ts reports.
    const el = await mount({ actionLabel: '' });
    expect(action(el)).toBeNull();
    expect(el.shadowRoot?.querySelectorAll('button').length).toBe(0);
  });

  it('omits the detail when the title says it all', async () => {
    const el = await mount({ detail: '' });
    expect(el.shadowRoot?.querySelector('.detail')).toBeNull();
    expect(text(el, '.title')).toBe('No documents in this workspace yet');
  });

  it('uses no heading element, because it cannot see the outline it lands in', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
  });

  it('resolves an untitled empty state to the error state — a blank frame is the defect it prevents', async () => {
    const el = await mount({ title: '   ' });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'blank' as EmptyState['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the message when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('draws two skeleton lines while loading, the shape of its title and detail', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelectorAll('.state-skeleton .sk-line').length).toBe(2);
  });

  it('draws the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });

  it.each([
    ['title', 't'.repeat(201)],
    ['detail', 'd'.repeat(2_001)],
    ['actionLabel', 'a'.repeat(121)],
  ] as const)('fails closed before oversized %s text reaches the DOM', async (prop, value) => {
    const el = await mount({ [prop]: value });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(el.shadowRoot?.textContent).not.toContain(value);
  });

  it('fails closed on runtime values that bypass the schema', async () => {
    const el = await mount({ detail: 42 as unknown as string });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('EmptyState entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(EmptyStateEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(EmptyStateEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...EmptyStateEntry.parts].sort()).toEqual(['action', 'detail', 'root', 'state', 'state-action', 'state-glyph', 'title']);
  });

  it('bounds caller strings and the emitted action label', () => {
    const shape = EmptyStateEntry.props.shape;
    expect(shape.title?.safeParse('t'.repeat(201)).success).toBe(false);
    expect(shape.detail?.safeParse('d'.repeat(2_001)).success).toBe(false);
    expect(shape.actionLabel?.safeParse('a'.repeat(121)).success).toBe(false);
    expect(
      EmptyStateEntry.events.ActionActivated?.detail.safeParse({ actionLabel: 'a'.repeat(121) })
        .success,
    ).toBe(false);
  });

  it('publishes disabled without adding icon or URL authority', () => {
    expect(EmptyStateEntry.props.shape.disabled?.safeParse(true).success).toBe(true);
    expect(EmptyStateEntry.elementProperties).toContainEqual({ name: 'disabled', kind: 'boolean' });
    expect(Object.keys(EmptyStateEntry.props.shape)).not.toEqual(
      expect.arrayContaining(['icon', 'url', 'href']),
    );
  });

  it('never apologises and never shrugs, in its own copy or its example', () => {
    // The house voice states.ts enforces on the five designed states, applied
    // to the visible copy this component ships as its example — the wording is
    // the whole component, and "Sorry, nothing to see here" is the screen it
    // exists to replace.
    const banned = /\b(sorry|apolog|oops|unfortunately|nothing to see here|no data)\b/i;
    const shipped = [
      EmptyStateEntry.description,
      String(EmptyStateEntry.preview?.props.title ?? ''),
      String(EmptyStateEntry.preview?.props.detail ?? ''),
      String(EmptyStateEntry.preview?.props.actionLabel ?? ''),
      ...Object.values(EmptyStateEntry.states).map(
        (copy) => `${copy.title} ${copy.detail ?? ''} ${copy.action ?? ''}`,
      ),
    ].join(' ');
    // The description names the banned phrasing in order to forbid it, so it
    // is checked separately from the copy a consumer would actually see.
    expect(banned.test(shipped.replace(EmptyStateEntry.description, ''))).toBe(false);
  });
});
