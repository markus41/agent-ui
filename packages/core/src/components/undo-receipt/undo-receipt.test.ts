import { describe, it, expect, beforeEach } from 'vitest';
import './undo-receipt.js';
import { UndoReceipt, UndoReceiptEntry, RECEIPT_PHASES } from './undo-receipt.js';

const BASE = {
  actionSummary: 'Moved 3 files into Contracts',
  completedAt: 'Filed 3:14 PM',
};

async function mount(props: Partial<UndoReceipt> = {}): Promise<UndoReceipt> {
  const el = document.createElement('aui-undo-receipt') as UndoReceipt;
  Object.assign(el, { ...BASE, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: UndoReceipt, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('UndoReceipt element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(UndoReceiptEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(UndoReceiptEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('states the completed action in its own words, with when it completed', async () => {
    const el = await mount({ phase: 'reversible' });
    expect(text(el, '.summary')).toBe('Moved 3 files into Contracts');
    expect(text(el, '.timestamp')).toBe('Filed 3:14 PM');
  });

  /**
   * The load-bearing case: an unavailable reversal must still report the
   * completed action rather than disappear. The fact line is asserted
   * identically to the `reversible` case above — same summary, same
   * timestamp — precisely because nothing about the fact may change when the
   * offer goes away.
   */
  it('keeps stating the completed action once the reversal is gone, rather than vanishing', async () => {
    const el = await mount({ phase: 'irreversible' });
    expect(text(el, '.summary')).toBe('Moved 3 files into Contracts');
    expect(text(el, '.timestamp')).toBe('Filed 3:14 PM');
    expect(text(el, '.status')).toContain('cannot be undone');
    expect(el.shadowRoot?.querySelector('[part="root"]')).not.toBeNull();
  });

  it('offers the actions slot only while the reversal is genuinely available', async () => {
    const reversible = await mount({ phase: 'reversible' });
    expect(reversible.shadowRoot?.querySelector('.actions')?.hasAttribute('hidden')).toBe(false);

    for (const phase of RECEIPT_PHASES.filter((candidate) => candidate !== 'reversible')) {
      const el = await mount({ phase });
      expect(el.shadowRoot?.querySelector('.actions')?.hasAttribute('hidden')).toBe(true);
    }
  });

  it('defaults an unrecognised phase to irreversible rather than assuming a reversal is open', async () => {
    const el = await mount({ phase: 'undo-forever' as UndoReceipt['phase'] });
    expect(el.shadowRoot?.querySelector('[part="root"]')?.getAttribute('data-phase')).toBe(
      'irreversible',
    );
    expect(el.shadowRoot?.querySelector('.actions')?.hasAttribute('hidden')).toBe(true);
  });

  it.each(RECEIPT_PHASES)('gives the %s phase a status line in plain language', async (phase) => {
    const el = await mount({ phase });
    expect(text(el, '.status')).not.toBe('');
  });

  it('prefers host-supplied status copy over the built-in phase copy', async () => {
    const el = await mount({ phase: 'reversible', statusCopy: 'You can undo this until you close the app.' });
    expect(text(el, '.status')).toBe('You can undo this until you close the app.');
  });

  it('falls back to phase copy for blank status text', async () => {
    const el = await mount({ phase: 'reversed', statusCopy: '   ' });
    expect(text(el, '.status')).toBe('This was undone.');
  });

  it('renders no control of its own: the actions slot is the only way to act', async () => {
    const el = await mount({ phase: 'reversible' });
    expect(el.shadowRoot?.querySelectorAll('button')).toHaveLength(0);
  });

  it('emits no event when the actions slot is activated: this element only reports data, never a decision', async () => {
    // There is no confirm/decision event in this element's contract at all —
    // asserted structurally, the same way the consent-boundary guard checks
    // the whole catalog: an entry with an undo/reversal decision in its event
    // detail would be an offender there.
    expect(Object.keys(UndoReceiptEntry.events)).toEqual([]);
  });

  it('downgrades to error when the action summary is missing', async () => {
    const el = await mount({ actionSummary: '', phase: 'reversible' });
    expect(el.shadowRoot?.querySelector('[part="state"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('[part="root"]')).toBeNull();
  });

  it('downgrades to error when the completed-at stamp is missing', async () => {
    const el = await mount({ completedAt: '', phase: 'reversible' });
    expect(el.shadowRoot?.querySelector('[part="state"]')).not.toBeNull();
  });
});
