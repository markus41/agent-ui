import { describe, it, expect, beforeEach, vi } from 'vitest';
import './toast.js';
import { ToastEntry, type Toast } from './toast.js';

async function mount(props: Partial<Toast> = {}): Promise<Toast> {
  const el = document.createElement('aui-toast') as Toast;
  Object.assign(el, { message: 'Report saved to your workspace.', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function query(el: Toast, selector: string): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
}

describe('Toast element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('announces politely by default, as a whole message rather than the words that changed', async () => {
    // The defect the 27 hand-rolled regions were reaching for: a toast that
    // announces nothing. role, aria-live and aria-atomic are all silent when
    // wrong, so all three are pinned here.
    const el = await mount();
    const root = query(el, '[part="root"]');
    expect(root?.getAttribute('role')).toBe('status');
    expect(root?.getAttribute('aria-live')).toBe('polite');
    expect(root?.getAttribute('aria-atomic')).toBe('true');
  });

  it('interrupts for danger, and only for danger', async () => {
    // Something that failed has earned the interruption; "Saved" has not, and a
    // surface where everything interrupts is one where people turn the
    // announcements off.
    const el = await mount({ tone: 'danger' });
    expect(query(el, '[part="root"]')?.getAttribute('role')).toBe('alert');
    expect(query(el, '[part="root"]')?.getAttribute('aria-live')).toBe('assertive');

    for (const tone of ['neutral', 'info', 'success', 'warning'] as const) {
      const quiet = await mount({ tone });
      expect(query(quiet, '[part="root"]')?.getAttribute('role'), tone).toBe('status');
    }
  });

  it('carries the meaning in the message, with the tone mark hidden from a reader', async () => {
    // Colour is the one signal that does not survive greyscale, forced-colors
    // or a screen reader, so the mark is decoration and says so.
    const el = await mount({ message: 'Upload failed', tone: 'danger' });
    expect(query(el, '[part="mark"]')?.getAttribute('aria-hidden')).toBe('true');
    expect(query(el, '[part="message"]')?.textContent?.trim()).toBe('Upload failed');
  });

  it('sets data-palette from tone, which is what re-points the eight palette roles', async () => {
    const el = await mount({ tone: 'warning' });
    expect(el.getAttribute('data-palette')).toBe('warning');
    el.tone = 'info';
    await el.updateComplete;
    expect(el.getAttribute('data-palette')).toBe('info');
  });

  it('falls back to the neutral palette for an unrecognised tone', async () => {
    // Model-generated props: an unknown tone must not leave the attribute
    // pointing at a palette block that does not exist, which would strand the
    // eight roles half-resolved.
    const el = await mount({ tone: 'urgent' as Toast['tone'] });
    expect(el.getAttribute('data-palette')).toBe('neutral');
    expect(query(el, '[part="root"]')?.getAttribute('role')).toBe('status');
  });

  it('reports the action press, naming the action that was pressed', async () => {
    const el = await mount({ actionLabel: 'View it' });
    const seen: unknown[] = [];
    el.addEventListener('aui-toast-action-activated', (event) =>
      seen.push((event as CustomEvent).detail),
    );
    query(el, '[part="action"]')?.click();
    await el.updateComplete;
    expect(seen).toEqual([{ actionLabel: 'View it' }]);
  });

  it('offers no action at all when it has no words for one', async () => {
    // An unlabelled action button is a control nobody can name, and the empty
    // string is what an omitted optional prop arrives as.
    const el = await mount({ actionLabel: '   ' });
    expect(query(el, '[part="action"]')).toBeNull();
  });

  it('reports a dismissal, naming the message being put away', async () => {
    const el = await mount({ dismissible: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-toast-dismissed', (event) =>
      seen.push((event as CustomEvent).detail),
    );
    query(el, '[part="dismiss"]')?.click();
    await el.updateComplete;
    expect(seen).toEqual([{ message: 'Report saved to your workspace.' }]);
  });

  it('never removes itself — how long a message stays is the host"s call', async () => {
    const el = await mount({ dismissible: true });
    query(el, '[part="dismiss"]')?.click();
    await el.updateComplete;
    expect(el.isConnected).toBe(true);
    expect(query(el, '[part="root"]')).not.toBeNull();
  });

  it('owns no dismissal timer through hover, disconnect, or reconnect', async () => {
    vi.useFakeTimers();
    try {
      const el = await mount({ dismissible: true });
      const root = query(el, '[part="root"]');

      root?.dispatchEvent(new MouseEvent('mouseenter'));
      vi.advanceTimersByTime(60_000);
      root?.dispatchEvent(new MouseEvent('mouseleave'));
      el.remove();
      vi.advanceTimersByTime(60_000);
      document.body.append(el);
      await el.updateComplete;

      expect(vi.getTimerCount()).toBe(0);
      expect(el.isConnected).toBe(true);
      expect(query(el, '[part="root"]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps one bounded ready DOM through message churn and reconnects', async () => {
    const el = await mount({ actionLabel: 'View it', dismissible: true });
    const root = query(el, '[part="root"]');
    const nodeCount = el.shadowRoot?.querySelectorAll('*').length;

    for (let index = 0; index < 25; index += 1) {
      el.message = `Report ${index + 1} saved to your workspace.`;
      el.tone = index % 2 === 0 ? 'success' : 'info';
      await el.updateComplete;
      el.remove();
      document.body.append(el);
    }

    expect(query(el, '[part="root"]')).toBe(root);
    expect(el.shadowRoot?.querySelectorAll('*')).toHaveLength(nodeCount ?? 0);
    expect(el.shadowRoot?.querySelectorAll('[part="action"]')).toHaveLength(1);
    expect(el.shadowRoot?.querySelectorAll('[part="dismiss"]')).toHaveLength(1);
  });

  it('names both controls in words rather than an unnameable glyph', async () => {
    const el = await mount({ actionLabel: 'View it', dismissible: true });
    expect(query(el, '[part="action"]')?.textContent?.trim()).toBe('View it');
    expect(query(el, '[part="dismiss"]')?.textContent?.trim()).toBe('Dismiss');
  });

  it('offers no dismiss control unless the host said a person may put it away', async () => {
    const el = await mount({ dismissible: false });
    expect(query(el, '[part="dismiss"]')).toBeNull();
  });

  it('resolves a wordless message to the error state rather than an empty live region', async () => {
    const el = await mount({ message: '  ' });
    expect(query(el, '[part="root"]')).toBeNull();
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
    // U-018: the block carries no role; the assertive channel is the announcer.
    expect(query(el, '.state')?.hasAttribute('role')).toBe(false);
    expect(query(el, '.surface-live-alert')?.getAttribute('role')).toBe('alert');
    expect(query(el, '.surface-live-region')?.textContent).toBe('');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'shown' as Toast['state'] });
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the message when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(query(el, '[part="root"]')).toBeNull();
    expect(query(el, '.state')?.textContent?.trim()).not.toBe('');
  });

  it('draws a skeleton line while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(query(el, '.state-skeleton .sk-line')).not.toBeNull();
  });

  it('draws the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(query(el, '.state-dots')).not.toBeNull();
  });

  it('keeps the message as an unreachable spacer while loading, so the box is the message\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the real message stays in flow so a toast stack does not
    // reflow the moment one entry starts loading, and is hidden from readers
    // and from the tab order because it is last render's words, not this
    // one's.
    const el = await mount({ state: 'loading', actionLabel: 'View it', dismissible: true });
    const root = query(el, '[part="root"]');
    expect(root).not.toBeNull();
    const spacer = root?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('loading');
  });

  it('keeps the message on screen while streaming, busy, and drops both control presses', async () => {
    const el = await mount({ state: 'streaming', actionLabel: 'View it', dismissible: true });
    const root = query(el, '[part="root"]');
    expect(root?.closest('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    expect(root?.getAttribute('aria-busy')).toBe('true');

    let actionPresses = 0;
    let dismissals = 0;
    el.addEventListener('aui-toast-action-activated', () => (actionPresses += 1));
    el.addEventListener('aui-toast-dismissed', () => (dismissals += 1));
    const action = query(el, '[part="action"]') as HTMLButtonElement;
    const dismiss = query(el, '[part="dismiss"]') as HTMLButtonElement;
    expect(action.disabled).toBe(true);
    expect(dismiss.disabled).toBe(true);
    action.click();
    dismiss.click();
    expect(actionPresses).toBe(0);
    expect(dismissals).toBe(0);
    expect(query(el, '.state-keep.state-reserved .state')).not.toBeNull();
  });
});

describe('Toast entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ToastEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ToastEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...ToastEntry.parts].sort()).toEqual(['action', 'dismiss', 'mark', 'message', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('projects no children — a toast is one line and its own controls', () => {
    expect(ToastEntry.acceptsChildren).toBe(false);
  });

  it('ships no approval vocabulary in its default or example copy', () => {
    // A toast is the worst possible home for a decision: it appears
    // unrequested and the host may take it away. Anything a person must agree
    // to belongs in an ActionCard, whose controls the host owns (issue #18).
    const words = ['approve', 'decline', 'deny', 'reject', 'confirm', 'allow', 'consent'];
    const shipped = [
      ToastEntry.description,
      String(ToastEntry.preview?.props.message ?? ''),
      String(ToastEntry.preview?.props.actionLabel ?? ''),
      ...Object.values(ToastEntry.states).map(
        (copy) => `${copy.title} ${copy.detail ?? ''} ${copy.action ?? ''}`,
      ),
    ]
      .join(' ')
      .toLowerCase();
    expect(words.filter((word) => shipped.includes(word))).toEqual([]);
  });
});
