import { describe, it, expect, beforeEach } from 'vitest';
import './dialog.js';
import { DialogEntry, type Dialog } from './dialog.js';
import { setLocaleContext } from '../../localization.js';

async function mount(props: Partial<Dialog> = {}): Promise<Dialog> {
  const el = document.createElement('aui-dialog') as Dialog;
  Object.assign(el, { open: true, heading: 'Rename this workspace', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function native(el: Dialog): HTMLDialogElement | null {
  return el.shadowRoot?.querySelector<HTMLDialogElement>('.root') ?? null;
}

function rolePanel(el: Dialog): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>('[role="dialog"], [role="alertdialog"]') ?? null;
}

function query(el: Dialog, selector: string): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
}

function dismissals(el: Dialog): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener('aui-dialog-dismissed', (event) =>
    seen.push((event as CustomEvent).detail),
  );
  return seen;
}

describe('Dialog element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is a native <dialog>, which is what supplies the focus trap and Escape', async () => {
    const el = await mount();
    expect(native(el)?.tagName).toBe('DIALOG');
  });

  it('keeps modal, anchored, and alert semantics distinct', async () => {
    const modal = await mount({ variant: 'modal' });
    expect(native(modal)?.getAttribute('role')).toBe('dialog');
    expect(native(modal)?.getAttribute('aria-modal')).toBe('true');

    const anchored = await mount({ variant: 'anchored' });
    expect(native(anchored)).toBeNull();
    expect(rolePanel(anchored)?.getAttribute('role')).toBe('dialog');
    expect(rolePanel(anchored)?.getAttribute('aria-modal')).toBe('false');

    const alert = await mount({ variant: 'alert', description: 'This cannot be undone.' });
    expect(native(alert)?.getAttribute('role')).toBe('alertdialog');
    expect(native(alert)?.getAttribute('aria-modal')).toBe('true');
    expect(native(alert)?.getAttribute('aria-describedby')).toBe('dialog-description');
  });

  it('puts safe public identity and IDREFs on the actual role-bearing panel', async () => {
    const el = await mount({
      variant: 'anchored',
      panelId: 'account-panel',
      labelledBy: 'account-trigger',
      describedBy: 'account-help extra-help',
    });
    expect(rolePanel(el)?.id).toBe('account-panel');
    expect(rolePanel(el)?.getAttribute('aria-labelledby')).toBe('account-trigger');
    expect(rolePanel(el)?.getAttribute('aria-describedby')).toBe('account-help extra-help');

    el.panelId = 'not an id';
    el.labelledBy = 'also not valid!';
    await el.updateComplete;
    expect(rolePanel(el)?.hasAttribute('id')).toBe(false);
    expect(rolePanel(el)?.getAttribute('aria-labelledby')).toBe('dialog-heading');
  });

  it('opens and closes the native element imperatively rather than by binding the attribute', async () => {
    // The failure this pins: `?open=${this.open}` looks equivalent and is not.
    // Removing the attribute from a modal dialog does NOT take it out of the
    // top layer -- only close() does -- so an attribute binding leaves an
    // invisible dialog swallowing every click on the page.
    const el = await mount({ open: true });
    expect(native(el)?.open).toBe(true);

    el.open = false;
    await el.updateComplete;
    expect(native(el)?.open).toBe(false);

    el.open = true;
    await el.updateComplete;
    expect(native(el)?.open).toBe(true);
  });

  it('takes its accessible name from the heading it points aria-labelledby at', async () => {
    const el = await mount({ heading: 'Rename this workspace' });
    const labelledBy = native(el)?.getAttribute('aria-labelledby');
    expect(labelledBy).toBe('dialog-heading');
    expect(query(el, `#${labelledBy}`)?.textContent?.trim()).toBe('Rename this workspace');
  });

  it('describes itself only when it has a description to point at', async () => {
    // An aria-describedby naming an element that does not exist is worse than
    // none: the description silently resolves to nothing.
    const without = await mount();
    expect(native(without)?.hasAttribute('aria-describedby')).toBe(false);
    expect(query(without, '[part="description"]')?.hasAttribute('hidden')).toBe(true);
    without.open = false;
    await without.updateComplete;
    without.remove();

    const withText = await mount({ description: 'It appears everywhere this is listed.' });
    const describedBy = native(withText)?.getAttribute('aria-describedby');
    expect(describedBy).toBe('dialog-description');
    expect(query(withText, `#${describedBy}`)?.textContent?.trim()).toBe(
      'It appears everywhere this is listed.',
    );
  });

  it('reports Escape as a dismissal request and refuses to close itself', async () => {
    // Controlled: the host owns `open`. Letting the platform close the element
    // would leave `open` saying true while nothing is on screen.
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
    // The dangerous half: a non-dismissible dialog that the platform closes
    // anyway discards the question, and the host never hears about it.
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

  it('reports outside and Escape requests for an anchored panel without closing it', async () => {
    const el = await mount({ variant: 'anchored', dismissible: true });
    const seen = dismissals(el);
    query(el, '.catcher')?.click();
    query(el, '.anchored-panel')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await el.updateComplete;
    expect(seen).toEqual([{ reason: 'outside' }, { reason: 'escape' }]);
    expect(el.open).toBe(true);
    expect(rolePanel(el)).not.toBeNull();
  });

  it('offers no Close control, and no backdrop dismissal, when it is not dismissible', async () => {
    const el = await mount({ dismissible: false });
    const seen = dismissals(el);
    expect(query(el, '.dismiss')).toBeNull();
    query(el, '[part="backdrop"]')?.click();
    await el.updateComplete;
    expect(seen).toEqual([]);
  });

  it('names its Close control in words rather than an unnameable glyph', async () => {
    const el = await mount({ dismissible: true });
    expect(query(el, '.dismiss')?.textContent?.trim()).toBe('Close');
  });

  it('localizes the built-in close control', async () => {
    const el = await mount({ dismissible: true });
    setLocaleContext(el, {
      messages: ({ id, defaultMessage }) => id === 'dialog.close' ? 'Cerrar' : defaultMessage,
    });
    await el.updateComplete;
    expect(query(el, '.dismiss')?.textContent?.trim()).toBe('Cerrar');
  });

  it('reflects size so the recipe rule in its own stylesheet matches', async () => {
    const el = await mount({ size: 'lg' });
    expect(el.getAttribute('size')).toBe('lg');
  });

  it('reflects the declared default too, so an unconfigured dialog is still sized', async () => {
    const el = await mount();
    expect(el.getAttribute('size')).toBe('md');
  });

  it('resolves an unnamed dialog to the error state rather than an unnamed modal layer', async () => {
    const el = await mount({ heading: '   ' });
    expect(native(el)).toBeNull();
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
    // U-018: the block carries no role; the assertive channel is the announcer.
    expect(query(el, '.state')?.hasAttribute('role')).toBe(false);
    expect(query(el, '.surface-live-alert')?.getAttribute('role')).toBe('alert');
    expect(query(el, '.surface-live-region')?.textContent).toBe('');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'shown' as Dialog['state'] });
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the dialog when not ready', async () => {
    const el = await mount({ state: 'loading' });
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

  it('gives the host both a body and an actions slot, and supplies no control of its own', async () => {
    // Issue #18: a step a person must agree to belongs to the host's own light
    // DOM, so a blocked or failed custom element cannot take the control down
    // with it. The dialog offers the place; it never fills it.
    const el = await mount({ dismissible: false });
    expect(query(el, '[part="body"] slot:not([name])')).not.toBeNull();
    expect(query(el, '[part="actions"] slot[name="actions"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('button').length).toBe(0);
  });
});

describe('Dialog entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(DialogEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(DialogEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('is A2UI eligible with bounded inert identity and copy inputs', () => {
    expect(DialogEntry.a2uiEligibility).toBe('a2ui-eligible');
    const valid = { open: true, heading: 'Delete this project?', state: 'ready' };
    expect(DialogEntry.props.safeParse(valid).success).toBe(true);
    expect(DialogEntry.props.safeParse({ ...valid, heading: 'x'.repeat(301) }).success).toBe(false);
    expect(DialogEntry.props.safeParse({ ...valid, panelId: 'bad id' }).success).toBe(false);
    expect(DialogEntry.props.safeParse({ ...valid, labelledBy: 'ok-id other-id' }).success).toBe(true);
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...DialogEntry.parts].sort()).toEqual([
      'actions',
      'backdrop',
      'body',
      'description',
      'heading',
      'panel',
      'root',
      'state',
      'state-action',
      'state-glyph',
    ]);
  });

  it('projects children — the body and the controls are the host"s', () => {
    expect(DialogEntry.acceptsChildren).toBe(true);
  });

  it('ships no approval vocabulary in its default or example copy', () => {
    // consent-boundary.test.ts pins the allowlist to ToolCallCard alone. A
    // CALLER may pass such a label into the actions slot -- that slot is the
    // host's -- but shipping one as the preview or the state copy would put
    // this component on the wrong side of that boundary by default.
    const words = ['approve', 'decline', 'deny', 'reject', 'confirm', 'allow', 'consent'];
    const shipped = [
      DialogEntry.description,
      String(DialogEntry.preview?.props.heading ?? ''),
      String(DialogEntry.preview?.props.description ?? ''),
      ...Object.values(DialogEntry.states).map(
        (copy) => `${copy.title} ${copy.detail ?? ''} ${copy.action ?? ''}`,
      ),
    ]
      .join(' ')
      .toLowerCase();
    expect(words.filter((word) => shipped.includes(word))).toEqual([]);
  });
});
