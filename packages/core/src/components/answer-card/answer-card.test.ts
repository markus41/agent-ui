import { describe, it, expect, beforeEach } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './answer-card.js';
import { AnswerCardEntry, type AnswerCard, type AnswerSource } from './answer-card.js';
import { setLocaleContext } from '../../localization.js';

const SOURCES: readonly AnswerSource[] = [
  { id: 'q3-board-pack', title: 'Q3 board pack.docx', url: 'https://example.invalid/q3' },
  { id: 'renewal-thread', title: 'Renewal thread' },
];

async function mount(props: Partial<AnswerCard> = {}): Promise<AnswerCard> {
  const el = document.createElement('aui-answer-card') as AnswerCard;
  Object.assign(el, {
    text: 'Renewal risk is concentrated in two accounts.',
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function part(el: AnswerCard, name: string): Element | null {
  return el.shadowRoot?.querySelector(`[part~='${name}']`) ?? null;
}

describe('AnswerCard element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders the text and an optional lead above it', async () => {
    const el = await mount({ lead: 'Two accounts are at risk.' });
    expect(part(el, 'lead')?.textContent).toContain('Two accounts are at risk');
    expect(part(el, 'text')?.textContent).toContain('Renewal risk is concentrated');
  });

  it('never parses the text as markdown or HTML', async () => {
    const el = await mount({ text: '**bold** <script>alert(1)</script>' });
    expect(part(el, 'text')?.textContent).toBe('**bold** <script>alert(1)</script>');
    expect(el.shadowRoot?.querySelector('script')).toBeNull();
    expect(el.shadowRoot?.querySelector('strong')).toBeNull();
  });

  it('replaces the plain text with host-projected rich content through the body slot', async () => {
    const el = await mount();
    const rich = document.createElement('strong');
    rich.slot = 'body';
    rich.textContent = 'Rendered by the host';
    el.append(rich);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('slot[name="body"]')).not.toBeNull();
    expect(rich.getRootNode()).toBe(document);
  });

  describe('the zero-sources case is designed content, never empty or error', () => {
    it('renders the honest "No sources used" disclosure, not the empty or error state', async () => {
      const el = await mount({ sources: [] });
      expect(el.state).toBe('ready');
      expect(el.shadowRoot?.querySelector('.state[data-kind="empty"]')).toBeNull();
      expect(el.shadowRoot?.querySelector('.state[data-kind="error"]')).toBeNull();
      const disclosure = part(el, 'sources');
      expect(disclosure?.getAttribute('data-empty')).toBe('true');
      expect(part(el, 'sources-summary')?.textContent).toContain('No sources used');
      expect(el.shadowRoot?.querySelector('.sources-note')?.textContent).toContain(
        'there is nothing to check it against',
      );
    });

    it('shows the host-measured grounding note instead of the default line when supplied', async () => {
      const el = await mount({
        sources: [],
        groundingNote: 'I searched, and nothing in your workspace matched.',
      });
      expect(el.shadowRoot?.querySelector('.sources-note')?.textContent).toContain(
        'nothing in your workspace matched',
      );
    });

    it('shows the exact sources-used wording from HomeChat.razor for one and many', async () => {
      const one = await mount({ sources: [SOURCES[0]!] });
      expect(part(one, 'sources-summary')?.textContent?.trim()).toBe('1 source used');
      const many = await mount({ sources: SOURCES });
      expect(part(many, 'sources-summary')?.textContent?.trim()).toBe('2 sources used');
    });
  });

  describe('sources list', () => {
    it('renders a linked control for a source with a safe url, and reports its id when pressed', async () => {
      const el = await mount({ sources: SOURCES });
      const seen: unknown[] = [];
      el.addEventListener('aui-answer-source-activated', (event) => seen.push((event as CustomEvent).detail));
      const link = el.shadowRoot?.querySelector<HTMLButtonElement>('.source-link');
      expect(link?.textContent).toBe('Q3 board pack.docx');
      link?.click();
      expect(seen).toEqual([{ id: 'q3-board-pack' }]);
    });

    it('renders a source without a usable url as unavailable text, never a dead control', async () => {
      const el = await mount({ sources: SOURCES });
      const unavailable = el.shadowRoot?.querySelector('.source-unavailable');
      expect(unavailable?.textContent).toBe('Renewal thread — source link unavailable');
      expect(unavailable?.tagName).not.toBe('BUTTON');
    });

    it.each(['javascript:alert(1)', '//evil.example/path', 'https://user:pass@example.com/'])(
      'treats an unsafe source url as unavailable rather than a dead or dangerous control: %s',
      async (url) => {
        const el = await mount({ sources: [{ id: 'unsafe', title: 'Unsafe', url }] });
        expect(el.state).toBe('ready');
        expect(el.shadowRoot?.querySelector('.source-link')).toBeNull();
        expect(el.shadowRoot?.querySelector('.source-unavailable')).not.toBeNull();
      },
    );
  });

  describe('the rating control', () => {
    it('is not offered by default -- never offered is distinct from unrated', async () => {
      const el = await mount();
      expect(part(el, 'feedback')).toBeNull();
    });

    it('renders unrated with neither button pressed -- distinct from a neutral rating', async () => {
      const el = await mount({ feedback: 'offered' });
      const buttons = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.feedback-button') ?? [])];
      expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    });

    it('marks the host-owned rating as pressed without ever assigning it itself', async () => {
      const el = await mount({ feedback: 'offered', rating: 'up' });
      const up = el.shadowRoot?.querySelector('.feedback-button[data-rating="up"]');
      const down = el.shadowRoot?.querySelector('.feedback-button[data-rating="down"]');
      expect(up?.getAttribute('aria-pressed')).toBe('true');
      expect(down?.getAttribute('aria-pressed')).toBe('false');
      expect(el.rating).toBe('up');
    });

    it('reports a press and leaves "rating" for the host to set back', async () => {
      const el = await mount({ feedback: 'offered' });
      const seen: unknown[] = [];
      el.addEventListener('aui-answer-rated', (event) => seen.push((event as CustomEvent).detail));
      el.shadowRoot?.querySelector<HTMLButtonElement>('.feedback-button[data-rating="down"]')?.click();
      expect(seen).toEqual([{ rating: 'down' }]);
      expect(el.rating).toBe('unrated');
    });

    it('disables both buttons while a feedback write is in flight', async () => {
      const el = await mount({ feedback: 'offered', feedbackBusy: true });
      const seen: unknown[] = [];
      el.addEventListener('aui-answer-rated', (event) => seen.push((event as CustomEvent).detail));
      const buttons = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.feedback-button') ?? [])];
      expect(buttons.every((button) => button.disabled)).toBe(true);
      buttons[0]!.click();
      expect(seen).toEqual([]);
    });

    it('shows the status line only once the host has one to show', async () => {
      const bare = await mount({ feedback: 'offered' });
      expect(part(bare, 'feedback-status')).toBeNull();
      const saved = await mount({ feedback: 'offered', feedbackStatus: 'Feedback saved.' });
      expect(part(saved, 'feedback-status')?.textContent).toBe('Feedback saved.');
    });
  });

  it('projects host follow-ups (an edit card, suggestions) through the trailer slot', async () => {
    const el = await mount();
    const followUp = document.createElement('div');
    followUp.slot = 'trailer';
    followUp.textContent = 'Suggested next steps';
    el.append(followUp);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('slot[name="trailer"]')).not.toBeNull();
    expect(followUp.getRootNode()).toBe(document);
  });

  describe('state design', () => {
    it('treats blank text and lead together as empty, never a blank sources array', async () => {
      const el = await mount({ text: '', lead: '' });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    });

    it('refuses an invalid rating, feedback mode, or malformed source rather than guessing', async () => {
      const badRating = await mount({ rating: 'meh' as AnswerCard['rating'] });
      expect(badRating.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      const badFeedback = await mount({ feedback: 'always' as AnswerCard['feedback'] });
      expect(badFeedback.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      const badSource = await mount({ sources: [{ id: '', title: 'No id' }] });
      expect(badSource.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    });

    it('reserves the ready box while loading and streaming, so the answer does not reflow as it arrives', async () => {
      const loading = await mount({ state: 'loading' });
      const spacer = part(loading, 'root')?.closest('.state-keep-content');
      expect(spacer?.getAttribute('aria-hidden')).toBe('true');
      expect(spacer?.hasAttribute('inert')).toBe(true);
      expect(part(loading, 'state')?.getAttribute('data-kind')).toBe('loading');

      const streaming = await mount({ state: 'streaming', sources: SOURCES });
      expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved [part~="root"]')).not.toBeNull();
      expect(part(streaming, 'text')?.textContent).toContain('Renewal risk');
      expect(streaming.shadowRoot?.querySelector('.caret')?.hasAttribute('hidden')).toBe(false);
    });

    it('keeps the answer on screen under offline and disables the rating control', async () => {
      const el = await mount({ state: 'offline', feedback: 'offered' });
      expect(part(el, 'text')?.textContent).toContain('Renewal risk');
      expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
      const buttons = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.feedback-button') ?? [])];
      expect(buttons.every((button) => button.disabled)).toBe(true);
    });

    it('never puts a second role="status"/"alert" beside the shared live channels', async () => {
      const el = await mount({ feedback: 'offered', feedbackStatus: 'Feedback saved.' });
      const roled = [...(el.shadowRoot?.querySelectorAll('[role="status"],[role="alert"],[aria-live]') ?? [])];
      expect(roled.map((node) => node.className)).toEqual([
        'surface-live-region surface-live-status',
        'surface-live-region surface-live-alert',
      ]);
    });
  });

  it('localizes its own copy without replacing controlled content', async () => {
    const el = await mount({ feedback: 'offered', sources: [] });
    setLocaleContext(el, { messages: ({ id }) => `translated:${id}` });
    await el.updateComplete;
    expect(part(el, 'text')?.textContent).toContain('Renewal risk is concentrated');
    expect(part(el, 'sources-summary')?.textContent?.trim()).toBe('translated:answerCard.sources.noneSummary');
    expect(part(el, 'feedback-prompt')?.textContent?.trim()).toBe('translated:answerCard.feedback.prompt');
  });
});

describe('AnswerCard catalog entry', () => {
  it('declares all five states', () => {
    for (const state of REQUIRED_STATES) expect(AnswerCardEntry.states[state]).toBeDefined();
  });

  it('describes every prop', () => {
    for (const schema of Object.values(AnswerCardEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('keeps every prop optional except text and sources, so a minimal payload still validates', () => {
    expect(() => AnswerCardEntry.props.parse({ text: 'An answer.', sources: [], state: 'ready' })).not.toThrow();
  });

  it('reports source, rating, and correction intents, and never a decision', () => {
    expect(Object.keys(AnswerCardEntry.events).sort()).toEqual(['CorrectionRequested', 'Rated', 'SourceActivated']);
    for (const event of Object.values(AnswerCardEntry.events)) {
      expect(Object.keys(event.detail.shape)).not.toContain('decision');
    }
  });

  it('rejects an unsafe source url at the schema, defense in depth beside the element check', () => {
    expect(
      AnswerCardEntry.props.safeParse({
        text: 'An answer.',
        sources: [{ id: 'unsafe', title: 'Unsafe', url: 'javascript:alert(1)' }],
        state: 'ready',
      }).success,
    ).toBe(false);
  });

  it('declares exactly the parts it emits', () => {
    expect([...AnswerCardEntry.parts].sort()).toEqual([
      'body', 'caret', 'feedback', 'feedback-button', 'feedback-prompt', 'feedback-status',
      'lead', 'root', 'source-item', 'source-link', 'source-unavailable', 'sources',
      'sources-list', 'sources-summary', 'state', 'state-action', 'state-glyph',
      'text', 'trailer',
    ]);
  });

  it('previews a real answer with sources and the rating control offered', () => {
    const preview = AnswerCardEntry.props.parse(AnswerCardEntry.preview!.props);
    expect((preview.sources as unknown[]).length).toBeGreaterThan(0);
    expect(preview.feedback).toBe('offered');
  });
});
