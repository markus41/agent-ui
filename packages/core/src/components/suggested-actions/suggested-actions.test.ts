import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './suggested-actions.js';
import {
  MAX_SUGGESTED_ACTIONS,
  SuggestedActionsEntry,
  type SuggestedActions,
  type SuggestedActionItem,
} from './suggested-actions.js';
import styles from './suggested-actions.css?inline';
import { setLocaleContext } from '../../localization.js';

const SAMPLE: readonly SuggestedActionItem[] = [
  { key: 's-1', label: 'Summarize this thread', prompt: 'Summarize this thread for me.' },
  { key: 's-2', label: 'Schedule a follow-up', prompt: 'Schedule a follow-up meeting about this.' },
];

async function mount(props: Partial<SuggestedActions> = {}): Promise<SuggestedActions> {
  const el = document.createElement('aui-suggested-actions') as SuggestedActions;
  Object.assign(el, { suggestions: SAMPLE, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('SuggestedActions element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders one pressable chip per suggestion, labelled as a group', async () => {
    const el = await mount();
    const root = el.shadowRoot?.querySelector('.root');
    expect(root?.getAttribute('role')).toBe('group');
    const chips = el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip');
    expect(chips).toHaveLength(2);
    expect(chips?.[0]?.textContent).toContain('Summarize this thread');
  });

  it('reports the pressed suggestion by its opaque key, never by index', async () => {
    const el = await mount();
    const seen: CustomEvent[] = [];
    el.addEventListener('aui-suggested-action-pressed', (event) => seen.push(event as CustomEvent));
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip')[1]?.click();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.detail).toEqual({ key: 's-2', prompt: 'Schedule a follow-up meeting about this.' });
  });

  it('never sends, executes, or completes anything itself — it only reports a request', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('a[href]')).toBeNull();
    // No fetch, no navigation, no form submission surface anywhere in the shadow root.
    expect(el.shadowRoot?.querySelector('form')).toBeNull();
  });

  it('disables every chip and refuses to press while an exchange is in flight', async () => {
    const el = await mount({ disabled: true });
    const seen: CustomEvent[] = [];
    el.addEventListener('aui-suggested-action-pressed', (event) => seen.push(event as CustomEvent));
    const chips = el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip');
    expect([...(chips ?? [])].every((chip) => chip.disabled)).toBe(true);
    // A synthetic click bypasses native disabled suppression; the handler must still refuse.
    chips?.[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(seen).toHaveLength(0);
    expect(el.hasAttribute('disabled')).toBe(true);
  });

  describe('the honest nearest-alternative shape', () => {
    it('marks a declined-request alternative distinctly from an ordinary suggestion', async () => {
      const el = await mount({
        suggestions: [
          { key: 'ok', label: 'Send the email', prompt: 'Send the email now.' },
          {
            key: 'alt',
            label: 'Send a new email instead',
            prompt: 'Send a new email instead of replying to that thread.',
            alternativeFor: 'reply to an existing email thread that did not open this trail from Inbox',
          },
        ],
      });
      const chips = el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip');
      expect(chips?.[0]?.hasAttribute('data-alternative')).toBe(false);
      expect(chips?.[1]?.hasAttribute('data-alternative')).toBe(true);
      expect(chips?.[1]?.querySelector('.alt-prefix')?.textContent).toContain('Closest available');
      expect(chips?.[0]?.querySelector('.alt-prefix')).toBeNull();
    });

    it('carries alternativeFor on the pressed event only when the chip is an alternative', async () => {
      const el = await mount({
        suggestions: [
          {
            key: 'alt',
            label: 'Schedule a new meeting',
            prompt: 'Schedule a new meeting with them instead.',
            alternativeFor: 'move or reschedule a meeting',
          },
        ],
      });
      const seen: CustomEvent[] = [];
      el.addEventListener('aui-suggested-action-pressed', (event) => seen.push(event as CustomEvent));
      el.shadowRoot?.querySelector<HTMLButtonElement>('.chip')?.click();
      expect(seen[0]?.detail).toEqual({
        key: 'alt',
        prompt: 'Schedule a new meeting with them instead.',
        alternativeFor: 'move or reschedule a meeting',
      });
    });
  });

  describe('the no-suggestions case', () => {
    it('resolves to the empty designed state and invites an action, rather than disappearing', async () => {
      const el = await mount({ suggestions: [] });
      expect(el.state).toBe('ready');
      const state = el.shadowRoot?.querySelector('.state');
      expect(state?.getAttribute('data-kind')).toBe('empty');
      expect(state?.textContent).toContain('Nothing to suggest right now');
      expect(state?.textContent).toContain('Ask a question');
    });

    it('draws the same invitation, at the same structure, while still loading or streaming', async () => {
      for (const state of ['loading', 'streaming'] as const) {
        document.body.innerHTML = '';
        const el = await mount({ suggestions: [], state });
        // Reserved-size contract: renderReady() is called in flow under the
        // arrival notice, so the invitation row is present under BOTH the
        // loading shimmer and the streaming notice, not just once data lands.
        const row = el.shadowRoot?.querySelector('.row');
        expect(row).not.toBeNull();
        expect(row?.querySelector('.invite')?.textContent).toContain('Ask your own next question');
        expect(row?.querySelectorAll('.chip')).toHaveLength(0);
      }
    });
  });

  describe('reserved size', () => {
    it('lays the ready row in flow under loading and streaming (reservesReadyBox)', async () => {
      for (const state of ['loading', 'streaming'] as const) {
        document.body.innerHTML = '';
        const el = await mount({ state });
        const row = el.shadowRoot?.querySelector('.row');
        expect(row).not.toBeNull();
        expect(row?.querySelectorAll('.chip')).toHaveLength(2);
        const keep = el.shadowRoot?.querySelector('.state-keep');
        expect(keep).not.toBeNull();
        expect(keep?.classList.contains('state-reserved')).toBe(true);
      }
    });

    it('gives the row a non-zero minimum height whether populated or empty, at the CSS level', () => {
      // jsdom performs no real layout, so the floor this asserts is the rule
      // itself rather than a measured pixel box — the same reason
      // ApprovalCard's own state-notice CSS is asserted by pattern
      // (approval-card.test.ts, "keeps the ready-state live region visually
      // hidden"). The floor is on `.row`, not on a suggestion count, so it
      // applies identically whether the row holds zero chips or four.
      expect(styles).toMatch(/\.row\s*\{[^}]*min-block-size:\s*var\(--aui-space-7/);
    });
  });

  describe('controlled-data validation', () => {
    it('errors on a suggestion missing a usable label or prompt', async () => {
      const el = await mount({
        suggestions: [{ key: 'bad', label: '', prompt: 'Do the thing.' }] as SuggestedActionItem[],
      });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    });

    it('errors on a label past the 60-character bound', async () => {
      const el = await mount({
        suggestions: [{ key: 'bad', label: 'x'.repeat(61), prompt: 'Do the thing.' }],
      });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    });

    it('errors on duplicate keys rather than guessing which one a press meant', async () => {
      const el = await mount({
        suggestions: [
          { key: 'dupe', label: 'One', prompt: 'One.' },
          { key: 'dupe', label: 'Two', prompt: 'Two.' },
        ],
      });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    });

    it('errors past the four-suggestion cap rather than silently truncating', async () => {
      const tooMany = Array.from({ length: MAX_SUGGESTED_ACTIONS + 1 }, (_, index) => ({
        key: `k-${index}`,
        label: `Option ${index}`,
        prompt: `Prompt ${index}.`,
      }));
      const el = await mount({ suggestions: tooMany });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

      const atCap = tooMany.slice(0, MAX_SUGGESTED_ACTIONS);
      document.body.innerHTML = '';
      const ok = await mount({ suggestions: atCap });
      expect(ok.shadowRoot?.querySelector('.state')).toBeNull();
      expect(ok.shadowRoot?.querySelectorAll('.chip')).toHaveLength(MAX_SUGGESTED_ACTIONS);
    });

    it('errors on an alternativeFor that is present but blank', async () => {
      const el = await mount({
        suggestions: [{ key: 'bad', label: 'Try this', prompt: 'Try this.', alternativeFor: '  ' }],
      });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    });
  });

  describe('keyboard navigation', () => {
    it('moves focus between chips with the arrow keys', async () => {
      const el = await mount();
      const chips = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip') ?? [])];
      chips[0]?.focus();
      chips[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      expect(el.shadowRoot?.activeElement).toBe(chips[1]);
    });
  });

  describe('localization', () => {
    it('translates chrome under its own message key without touching controlled labels', async () => {
      const el = await mount();
      setLocaleContext(el, { messages: ({ id }) => `translated:${id}` });
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('.chip-label')?.textContent).toBe('Summarize this thread');
      expect(el.shadowRoot?.querySelector('.root')?.getAttribute('aria-label')).toBe(
        'translated:suggestedActions.groupLabel',
      );

      el.state = 'error';
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('.state-title')?.textContent).toBe(
        'translated:suggestedActions.state.error.title',
      );
    });
  });
});

describe('SuggestedActions catalog entry', () => {
  it('declares every state and documented prop', () => {
    for (const state of REQUIRED_STATES) expect(SuggestedActionsEntry.states[state]).toBeDefined();
    for (const schema of Object.values(SuggestedActionsEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('declares one event that reports a request, never a decision', () => {
    expect(Object.keys(SuggestedActionsEntry.events)).toEqual(['Pressed']);
    for (const event of Object.values(SuggestedActionsEntry.events)) {
      expect(Object.keys(event.detail.shape)).not.toContain('decision');
      expect(Object.keys(event.detail.shape)).not.toContain('sent');
    }
  });

  it('keeps every new prop optional, so no existing payload becomes invalid', () => {
    const before = { suggestions: [], state: 'ready' };
    expect(() => SuggestedActionsEntry.props.parse(before)).not.toThrow();
  });

  it('has no personalization axis and accepts no projected children', () => {
    expect(SuggestedActionsEntry.personalization).toBeNull();
    expect(SuggestedActionsEntry.acceptsChildren).toBe(false);
  });
});
