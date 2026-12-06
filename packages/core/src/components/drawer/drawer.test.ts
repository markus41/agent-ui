import { describe, it, expect, beforeEach } from 'vitest';
import './drawer.js';
import { DrawerEntry, type Drawer } from './drawer.js';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';

async function mount(props: Partial<Drawer> = {}): Promise<Drawer> {
  const el = document.createElement('aui-drawer') as Drawer;
  Object.assign(el, { open: true, heading: 'Filters', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function native(el: Drawer): HTMLDialogElement | null {
  return el.shadowRoot?.querySelector<HTMLDialogElement>('.root') ?? null;
}

function query(el: Drawer, selector: string): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
}

function dismissals(el: Drawer): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener('aui-drawer-dismissed', (event) =>
    seen.push((event as CustomEvent).detail),
  );
  return seen;
}

describe('Drawer element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    clearLocaleContext(document);
  });

  it('routes default controls and state copy through the message provider', async () => {
    setLocaleContext(document, { messages: ({ id }) => `[${id}]` });
    const ready = await mount({ dismissible: true });
    expect(query(ready, '.dismiss')?.textContent?.trim()).toBe('[drawer.close]');

    const error = await mount({ state: 'error' });
    expect(query(error, '.state-title')?.textContent).toBe('[drawer.state.error.title]');
    expect(query(error, '.state-detail')?.textContent).toBe('[drawer.state.error.detail]');
    expect(query(error, '.state-action')?.textContent).toBe('[drawer.state.error.action]');
  });

  it('is a native <dialog>, which is what supplies the focus trap and Escape', async () => {
    // A side panel is trivial CSS; the modality around it is not, and that is
    // the whole reason this leans on the platform element.
    const el = await mount();
    expect(native(el)?.tagName).toBe('DIALOG');
  });

  it('opens and closes the native element imperatively rather than by binding the attribute', async () => {
    // Removing the attribute from a modal dialog does NOT take it out of the
    // top layer -- only close() does -- so an attribute binding leaves an
    // invisible panel swallowing every click on the page.
    const el = await mount({ open: true });
    expect(native(el)?.open).toBe(true);

    el.open = false;
    await el.updateComplete;
    expect(native(el)?.open).toBe(false);

    el.open = true;
    await el.updateComplete;
    expect(native(el)?.open).toBe(true);
  });

  it('moves focus into the modal, restores it on close, and cleans up on disconnect', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();

    const el = await mount({ open: false });
    el.open = true;
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBe(native(el));

    el.open = false;
    await el.updateComplete;
    expect(document.activeElement).toBe(opener);

    el.open = true;
    await el.updateComplete;
    el.remove();
    await Promise.resolve();
    expect(document.activeElement).toBe(opener);
  });

  it('reasserts controlled open state after an unsolicited native close', async () => {
    const el = await mount({ open: false });
    const dialog = native(el);
    let openings = 0;
    Object.assign(dialog!, {
      showModal: () => {
        openings += 1;
        dialog?.setAttribute('open', '');
      },
      close: () => {
        dialog?.removeAttribute('open');
      },
    });

    el.open = true;
    await el.updateComplete;
    expect(openings).toBe(1);

    dialog?.removeAttribute('open');
    dialog?.dispatchEvent(new Event('close'));
    await el.updateComplete;
    expect(openings).toBe(2);
    expect(el.open).toBe(true);
    expect(dialog?.open).toBe(true);
  });

  it('takes its accessible name from the heading it points aria-labelledby at', async () => {
    const el = await mount({ heading: 'Filters' });
    const labelledBy = native(el)?.getAttribute('aria-labelledby');
    expect(labelledBy).toBe('drawer-heading');
    expect(query(el, `#${labelledBy}`)?.textContent?.trim()).toBe('Filters');
    expect(native(el)?.getAttribute('tabindex')).toBe('-1');
    expect(query(el, '[part="backdrop"]')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('reports Escape as a dismissal request and refuses to close itself', async () => {
    const el = await mount({ dismissible: true });
    const seen = dismissals(el);
    const cancel = new Event('cancel', { cancelable: true });
    native(el)?.dispatchEvent(cancel);
    await el.updateComplete;
    expect(seen).toEqual([{ reason: 'escape' }]);
    expect(cancel.defaultPrevented).toBe(true);
    expect(el.open).toBe(true);
  });

  it('still refuses the platform close on Escape when it is not dismissible', async () => {
    // A half-filled panel that the platform closes anyway is work discarded
    // with the host never hearing about it.
    const el = await mount({ dismissible: false });
    const seen = dismissals(el);
    const cancel = new Event('cancel', { cancelable: true });
    native(el)?.dispatchEvent(cancel);
    await el.updateComplete;
    expect(seen).toEqual([]);
    expect(cancel.defaultPrevented).toBe(true);
    expect(native(el)?.open).toBe(true);
  });

  it('reports a backdrop press and a Close press, naming which one it was', async () => {
    const el = await mount({ dismissible: true });
    const seen = dismissals(el);
    query(el, '[part="backdrop"]')?.click();
    query(el, '.dismiss')?.click();
    await el.updateComplete;
    expect(seen).toEqual([{ reason: 'backdrop' }, { reason: 'close-control' }]);
  });

  it('offers no Close control, and no backdrop dismissal, when it is not dismissible', async () => {
    const el = await mount({ dismissible: false });
    const seen = dismissals(el);
    expect(query(el, '.dismiss')).toBeNull();
    query(el, '[part="backdrop"]')?.click();
    await el.updateComplete;
    expect(seen).toEqual([]);
  });

  it('reflects side and size so the recipe rules in its own stylesheet match', async () => {
    // `:host([side='end'])` is the entire docking recipe -- which edge, which
    // border, which entrance. If the attribute stops being reflected the panel
    // silently collapses to the leading edge and nothing throws.
    const el = await mount({ side: 'start', size: 'lg' });
    expect(el.getAttribute('side')).toBe('start');
    expect(el.getAttribute('size')).toBe('lg');
  });

  it('reflects the declared defaults too, so an unconfigured drawer is still docked', async () => {
    const el = await mount();
    expect(el.getAttribute('side')).toBe('end');
    expect(el.getAttribute('size')).toBe('md');
  });

  it('resolves an unnamed panel to the error state rather than an unnamed modal layer', async () => {
    const el = await mount({ heading: '  ' });
    expect(native(el)).toBeNull();
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
    // U-018 (#96): the block is de-roled; the assertive channel announces an
    // error transition, and stays silent for initial content like this one.
    expect(query(el, '.state')?.hasAttribute('role')).toBe(false);
    expect(query(el, '.surface-live-region')?.textContent).toBe('');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'opened' as Drawer['state'] });
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the panel when not ready', async () => {
    const el = await mount({ state: 'streaming' });
    expect(native(el)).toBeNull();
    expect(query(el, '.state')?.textContent?.trim()).not.toBe('');
  });

  it('draws the panel silhouette — a heading line above a body block — while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.sk-line')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.sk-block')).not.toBeNull();
  });

  it('shows the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(query(el, '.state-dots')).not.toBeNull();
  });

  it('marks the state stale while offline', async () => {
    const el = await mount({ state: 'offline' });
    expect(query(el, '.state-stale')?.hasAttribute('hidden')).toBe(false);
  });

  it('gives the host a body slot and supplies no control of its own', async () => {
    const el = await mount({ dismissible: false });
    expect(query(el, '[part="body"] slot:not([name])')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('button').length).toBe(0);
  });
});

describe('Drawer entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(DrawerEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(DrawerEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...DrawerEntry.parts].sort()).toEqual(['backdrop', 'body', 'heading', 'panel', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('projects children — the panel"s content is the host"s', () => {
    expect(DrawerEntry.acceptsChildren).toBe(true);
  });

  it('names its two edges in reading order, never in pixels', () => {
    // "left"/"right" would be wrong in half the world's writing systems, and a
    // panel that opens over the content it belongs beside is worse than no
    // panel. The whole stylesheet is logical properties for the same reason.
    const side = DrawerEntry.props.shape['side'];
    expect(side?.description).toContain('reading order');
    expect(JSON.stringify(DrawerEntry.preview?.props)).not.toMatch(/left|right/i);
  });

  it('ships no approval vocabulary in its default or example copy', () => {
    const words = ['approve', 'decline', 'deny', 'reject', 'confirm', 'allow', 'consent'];
    const shipped = [
      DrawerEntry.description,
      String(DrawerEntry.preview?.props.heading ?? ''),
      ...Object.values(DrawerEntry.states).map(
        (copy) => `${copy.title} ${copy.detail ?? ''} ${copy.action ?? ''}`,
      ),
    ]
      .join(' ')
      .toLowerCase();
    expect(words.filter((word) => shipped.includes(word))).toEqual([]);
  });
});
