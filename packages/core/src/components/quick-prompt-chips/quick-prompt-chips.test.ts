import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './quick-prompt-chips.js';
import { QuickPromptChipsEntry, type QuickPromptChips, type QuickPromptChip } from './quick-prompt-chips.js';
import { setLocaleContext } from '../../localization.js';

const SINGLE_CHIP: QuickPromptChip = {
  key: 'schedule-a-meeting',
  label: 'Schedule a meeting',
  steps: [{ label: 'Schedule the meeting', prompt: 'Schedule a meeting with the right people and an agenda.' }],
};

const RECIPE_CHIP: QuickPromptChip = {
  key: 'complete-client-month-end',
  label: 'Complete a client month-end',
  steps: [
    { label: 'Set up the close', prompt: 'Create a project for the client month-end close with owners, source deadlines, review gates, and a final delivery date.' },
    { label: 'Prepare the workpapers', prompt: 'Prepare a spreadsheet that reconciles the client accounts and identifies exceptions needing reviewer attention.' },
    { label: 'Draft the client summary', prompt: 'Draft an email summarizing completed work, open questions, and the client next required actions.' },
  ],
};

async function mount(props: Partial<QuickPromptChips> = {}): Promise<QuickPromptChips> {
  const el = document.createElement('aui-quick-prompt-chips') as QuickPromptChips;
  Object.assign(el, { chips: [SINGLE_CHIP, RECIPE_CHIP], ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('QuickPromptChips element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a labelled toolbar of chips with a step badge only on the recipe', async () => {
    const el = await mount({ label: 'Quick prompts' });
    const toolbar = el.shadowRoot?.querySelector('[role="toolbar"]');
    expect(toolbar?.getAttribute('aria-labelledby')).toBe('quick-prompt-label');
    const chips = el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip');
    expect(chips).toHaveLength(2);
    expect(chips?.[0]?.querySelector('.chip-steps')).toBeNull();
    expect(chips?.[1]?.querySelector('.chip-steps')?.textContent).toContain('3');
  });

  it('falls back to a localized default toolbar label when none is supplied', async () => {
    const el = await mount({ label: '' });
    const toolbar = el.shadowRoot?.querySelector('[role="toolbar"]');
    expect(toolbar?.getAttribute('aria-label')).toBe('Quick prompts');
    expect(toolbar?.hasAttribute('aria-labelledby')).toBe(false);
  });

  it('reports the opaque key, label and full ordered steps on activation, never an index', async () => {
    const el = await mount();
    const seen: CustomEvent[] = [];
    el.addEventListener('aui-quick-prompt-activated', (event) => seen.push(event as CustomEvent));
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip')[1]?.click();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.detail).toEqual({
      key: 'complete-client-month-end',
      label: 'Complete a client month-end',
      steps: RECIPE_CHIP.steps,
    });
  });

  it('reports a single-prompt chip with exactly one step', async () => {
    const el = await mount();
    const seen: CustomEvent[] = [];
    el.addEventListener('aui-quick-prompt-activated', (event) => seen.push(event as CustomEvent));
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip')[0]?.click();
    expect(seen[0]?.detail.steps).toEqual(SINGLE_CHIP.steps);
  });

  describe('roving focus', () => {
    it('keeps exactly one chip at tabindex 0 and moves it with the arrow keys', async () => {
      const el = await mount();
      const chips = () => [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip') ?? [])];
      expect(chips().map((chip) => chip.tabIndex)).toEqual([0, -1]);

      const toolbar = el.shadowRoot?.querySelector<HTMLElement>('[role="toolbar"]');
      toolbar?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
      expect(chips().map((chip) => chip.tabIndex)).toEqual([-1, 0]);

      toolbar?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
      // Wraps back to the first member.
      expect(chips().map((chip) => chip.tabIndex)).toEqual([0, -1]);

      toolbar?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
      expect(chips().map((chip) => chip.tabIndex)).toEqual([-1, 0]);

      toolbar?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
      expect(chips().map((chip) => chip.tabIndex)).toEqual([0, -1]);
    });

    it('does not activate a chip on arrow movement, only on a real press', async () => {
      const el = await mount();
      const seen: CustomEvent[] = [];
      el.addEventListener('aui-quick-prompt-activated', (event) => seen.push(event as CustomEvent));
      const toolbar = el.shadowRoot?.querySelector<HTMLElement>('[role="toolbar"]');
      toolbar?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
      expect(seen).toHaveLength(0);
    });

    it('includes the overflow control as the last roving member', async () => {
      const el = await mount({ chips: [SINGLE_CHIP, RECIPE_CHIP], max: 1 });
      const toolbar = el.shadowRoot?.querySelector<HTMLElement>('[role="toolbar"]');
      const members = () => [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip, .overflow') ?? [])];
      expect(members()).toHaveLength(2);
      expect(members().map((member) => member.tabIndex)).toEqual([0, -1]);
      toolbar?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
      expect(members().map((member) => member.tabIndex)).toEqual([-1, 0]);
    });
  });

  describe('overflow disclosure', () => {
    it('collapses beyond max into a "+N more" control that reports nothing itself', async () => {
      const el = await mount({ max: 1 });
      expect(el.shadowRoot?.querySelectorAll('.chip')).toHaveLength(1);
      const overflow = el.shadowRoot?.querySelector<HTMLButtonElement>('.overflow');
      expect(overflow?.textContent).toContain('+1 more');
      expect(overflow?.getAttribute('aria-expanded')).toBe('false');

      const seen: CustomEvent[] = [];
      el.addEventListener('aui-quick-prompt-activated', (event) => seen.push(event as CustomEvent));
      overflow?.click();
      await el.updateComplete;
      expect(seen).toHaveLength(0);
      expect(el.shadowRoot?.querySelectorAll('.chip')).toHaveLength(2);
      expect(el.shadowRoot?.querySelector('.overflow')?.textContent).toContain('Show fewer');
    });

    it('shows every chip with no overflow control when max is unset', async () => {
      const el = await mount();
      expect(el.shadowRoot?.querySelectorAll('.chip')).toHaveLength(2);
      expect(el.shadowRoot?.querySelector('.overflow')).toBeNull();
    });
  });

  describe('designed states', () => {
    it('infers empty from a genuinely empty chip list while claiming ready', async () => {
      const el = await mount({ chips: [] });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
      expect(el.shadowRoot?.querySelector('.state-action')?.textContent).toContain('Ask what I can help with');
    });

    it('refuses malformed chip data rather than rendering half of it', async () => {
      const noKey = await mount({ chips: [{ label: 'Missing a key', steps: [{ label: 'x', prompt: 'x' }] }] as unknown as QuickPromptChip[] });
      expect(noKey.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

      const noSteps = await mount({ chips: [{ key: 'k', label: 'No steps', steps: [] }] as unknown as QuickPromptChip[] });
      expect(noSteps.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

      const dupeKeys = await mount({ chips: [SINGLE_CHIP, { ...RECIPE_CHIP, key: SINGLE_CHIP.key }] });
      expect(dupeKeys.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    });

    it('keeps already-arrived chips pressable while more are streaming in', async () => {
      const el = await mount({ state: 'streaming' });
      const seen: CustomEvent[] = [];
      el.addEventListener('aui-quick-prompt-activated', (event) => seen.push(event as CustomEvent));
      const chip = el.shadowRoot?.querySelector<HTMLButtonElement>('.chip');
      expect(chip?.getAttribute('aria-disabled')).toBeNull();
      chip?.click();
      expect(seen).toHaveLength(1);
    });

    it('renders inert placeholder chips while loading, reserving the ready row height', async () => {
      const el = await mount({ state: 'loading' });
      const kept = el.shadowRoot?.querySelector('.state-keep-content');
      expect(kept).not.toBeNull();
      expect(kept?.hasAttribute('inert')).toBe(true);
      expect(el.shadowRoot?.querySelector('.state-skeleton .sk-line')).not.toBeNull();
    });

    it('disables every chip while offline but keeps the last-known row visible and announced', async () => {
      const el = await mount({ state: 'offline' });
      const seen: CustomEvent[] = [];
      el.addEventListener('aui-quick-prompt-activated', (event) => seen.push(event as CustomEvent));
      const chip = el.shadowRoot?.querySelector<HTMLButtonElement>('.chip');
      expect(chip?.textContent).toContain('Schedule a meeting');
      expect(chip?.getAttribute('aria-disabled')).toBe('true');
      chip?.click();
      expect(seen).toHaveLength(0);
    });

    it('disables every chip when the host sets disabled, without removing it from the roving order', async () => {
      const el = await mount({ disabled: true });
      const seen: CustomEvent[] = [];
      el.addEventListener('aui-quick-prompt-activated', (event) => seen.push(event as CustomEvent));
      const chips = el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip');
      expect(chips?.[0]?.getAttribute('aria-disabled')).toBe('true');
      expect(chips?.[0]?.tabIndex).toBe(0);
      chips?.[0]?.click();
      expect(seen).toHaveLength(0);
    });
  });

  it('localizes chrome and state copy without replacing controlled chip content', async () => {
    const el = await mount();
    setLocaleContext(el, { messages: ({ id }) => `translated:${id}` });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.chip-label')?.textContent).toContain('Schedule a meeting');

    el.chips = [];
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.state-title')?.textContent).toBe('translated:quickPromptChips.state.empty.title');
  });
});

describe('QuickPromptChips catalog entry', () => {
  it('declares every state and documented prop, and one non-decision request event', () => {
    for (const state of REQUIRED_STATES) expect(QuickPromptChipsEntry.states[state]).toBeDefined();
    for (const schema of Object.values(QuickPromptChipsEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(Object.keys(QuickPromptChipsEntry.events)).toEqual(['Activated']);
    expect(QuickPromptChipsEntry.acceptsChildren).toBe(false);
    expect(QuickPromptChipsEntry.personalization).toBeNull();
  });

  it('keeps every new prop optional except the two the host must always supply', () => {
    expect(() => QuickPromptChipsEntry.props.parse({ chips: [], state: 'ready' })).not.toThrow();
  });
});
