import { describe, it, expect, beforeEach } from 'vitest';
import './canvas.js';
import { CanvasEntry, CANVAS_DISMISS_REASONS, type Canvas } from './canvas.js';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';

async function mount(props: Partial<Canvas> = {}): Promise<Canvas> {
  // One at a time: two open modals in one document is not a state a host can
  // produce, and the second showModal() reads an activeElement the first one
  // owns.
  for (const previous of document.querySelectorAll('aui-canvas')) previous.remove();
  const el = document.createElement('aui-canvas') as Canvas;
  Object.assign(el, { open: true, heading: 'Revenue by month', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function native(el: Canvas): HTMLDialogElement | null {
  return el.shadowRoot?.querySelector<HTMLDialogElement>('.root') ?? null;
}

function query(el: Canvas, selector: string): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
}

function dismissals(el: Canvas): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener('aui-canvas-dismissed', (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

describe('Canvas element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    clearLocaleContext(document);
  });

  it('routes its own control and state copy through the message provider', async () => {
    setLocaleContext(document, { messages: ({ id }) => `[${id}]` });
    const ready = await mount({ dismissible: true });
    expect(query(ready, '.dismiss')?.textContent?.trim()).toBe('[canvas.close]');

    const error = await mount({ state: 'error' });
    expect(query(error, '.state-title')?.textContent).toBe('[canvas.state.error.title]');
    expect(query(error, '.state-detail')?.textContent).toBe('[canvas.state.error.detail]');
    expect(query(error, '.state-action')?.textContent).toBe('[canvas.state.error.action]');
  });

  it('is a native <dialog>, which is what supplies the focus trap and Escape', async () => {
    const el = await mount();
    expect(native(el)?.tagName).toBe('DIALOG');
  });

  it('opens and closes the native element imperatively rather than by binding the attribute', async () => {
    // The layer this would strand is the WHOLE page, not a side panel.
    const el = await mount({ open: true });
    expect(native(el)?.open).toBe(true);

    el.open = false;
    await el.updateComplete;
    expect(native(el)?.open).toBe(false);

    el.open = true;
    await el.updateComplete;
    expect(native(el)?.open).toBe(true);
  });

  it('restores focus to whatever opened it', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();

    const el = await mount();
    el.open = false;
    await el.updateComplete;

    expect(document.activeElement).toBe(opener);
  });

  it('takes its accessible name from the heading it points aria-labelledby at', async () => {
    const el = await mount({ heading: 'Q3 workbook' });
    const labelledBy = native(el)?.getAttribute('aria-labelledby');
    expect(labelledBy).toBe('canvas-heading');
    expect(query(el, `#${labelledBy}`)?.textContent).toBe('Q3 workbook');
  });

  it('reports Escape as a dismissal request and refuses to close itself', async () => {
    const el = await mount({ dismissible: true });
    const seen = dismissals(el);

    const event = new Event('cancel', { cancelable: true });
    native(el)?.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(seen).toEqual([{ reason: 'escape' }]);
    expect(el.open).toBe(true);
  });

  it('still refuses the platform close on Escape when it is not dismissible', async () => {
    // Letting the platform close a controlled element would leave `open`
    // saying true with nothing on screen.
    const el = await mount({ dismissible: false });
    const seen = dismissals(el);

    const event = new Event('cancel', { cancelable: true });
    native(el)?.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(seen).toEqual([]);
  });

  it('reports a Close press, and offers no control at all when it is not dismissible', async () => {
    const el = await mount({ dismissible: true });
    const seen = dismissals(el);
    query(el, '.dismiss')?.click();
    expect(seen).toEqual([{ reason: 'close-control' }]);

    const fixed = await mount({ dismissible: false });
    expect(query(fixed, '.dismiss')).toBeNull();
  });

  it('has no backdrop dismissal region, because an invisible one is found by accident', async () => {
    const el = await mount({ dismissible: true });
    expect(query(el, '.backdrop')).toBeNull();
    expect(CANVAS_DISMISS_REASONS).toEqual(['escape', 'close-control']);
  });

  it('reflects measure so the recipe rule in its own stylesheet matches', async () => {
    const el = await mount({ measure: 'centred' });
    expect(el.getAttribute('measure')).toBe('centred');

    const unset = await mount();
    expect(unset.getAttribute('measure')).toBe('wide');
  });

  it('resolves an unnamed canvas to the error state rather than an unnamed full-screen layer', async () => {
    const el = await mount({ heading: '   ' });
    expect(query(el, '.state')?.dataset.kind).toBe('error');
  });

  it('shows the designed state instead of the work when not ready', async () => {
    const el = await mount({ state: 'loading' });
    expect(query(el, '.sheet')).toBeNull();
    expect(query(el, '.sk-line')).not.toBeNull();
  });

  it('gives the host a sheet slot and a toolbar slot, and supplies no tool of its own', async () => {
    const el = await mount({ dismissible: false });
    expect(query(el, '.sheet slot')?.getAttribute('name')).toBeNull();
    expect(query(el, 'slot[name="toolbar"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('button').length).toBe(0);
  });

  it('shows a subheading only when there is one', async () => {
    expect(query(await mount(), '.subheading')).toBeNull();
    const el = await mount({ subheading: 'Every column, at full width' });
    expect(query(el, '.subheading')?.textContent).toBe('Every column, at full width');
  });
});

describe('Canvas entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(CanvasEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(CanvasEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('projects children — what is on the canvas is the host"s', () => {
    expect(CanvasEntry.acceptsChildren).toBe(true);
  });

  it('never tells a host to open itself, because the host owns open', () => {
    // The description is model-facing: it has to send a model to the host's
    // state rather than to a method on this element.
    expect(CanvasEntry.description).toContain('CONTROLLED');
    expect(CanvasEntry.description).toContain('reports Dismissed');
  });
});
