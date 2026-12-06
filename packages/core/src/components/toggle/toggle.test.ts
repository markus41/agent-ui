import { describe, it, expect, beforeEach } from 'vitest';
import './toggle.js';
import { ToggleEntry, type Toggle } from './toggle.js';

async function mount(props: Partial<Toggle> = {}): Promise<Toggle> {
  const el = document.createElement('aui-toggle') as Toggle;
  Object.assign(el, {
    label: 'How much should the briefing carry?',
    onLabel: 'Broad context',
    offLabel: 'Only actionable items',
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function switchOf(el: Toggle): HTMLButtonElement {
  return el.shadowRoot?.querySelector<HTMLButtonElement>('.switch')!;
}

function text(el: Toggle, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('Toggle element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is a switch that reports its position to assistive technology', async () => {
    const el = await mount({ checked: true });
    expect(switchOf(el).getAttribute('role')).toBe('switch');
    expect(switchOf(el).getAttribute('aria-checked')).toBe('true');
  });

  it('names both positions in a person"s words rather than true and false', async () => {
    const on = await mount({ checked: true });
    expect(text(on, '.position')).toBe('Broad context');
    const off = await mount({ checked: false });
    expect(text(off, '.position')).toBe('Only actionable items');
  });

  it('falls back to On and Off when the two positions are unnamed', async () => {
    // Built without the mount helper's defaults: the point is what the element
    // does when a host sets NEITHER label, not what it does when told ''.
    const el = document.createElement('aui-toggle') as Toggle;
    el.label = 'Briefing depth';
    document.body.append(el);
    await el.updateComplete;
    expect(text(el, '.position')).toBe('Off');
    el.checked = true;
    await el.updateComplete;
    expect(text(el, '.position')).toBe('On');
  });

  it('reports the proposed position without mutating the host-confirmed position', async () => {
    const el = await mount({ checked: false });
    const detail: unknown[] = [];
    el.addEventListener('aui-toggle-change', (event) => detail.push((event as CustomEvent).detail));
    switchOf(el).click();
    await el.updateComplete;
    expect(el.checked).toBe(false);
    expect(switchOf(el).getAttribute('aria-checked')).toBe('false');
    expect(detail).toEqual([{ checked: true, label: 'How much should the briefing carry?' }]);
  });

  it('proposes the opposite of each position the host confirms', async () => {
    const el = await mount({ checked: false });
    const detail: unknown[] = [];
    el.addEventListener('aui-toggle-change', (event) => detail.push((event as CustomEvent).detail));
    switchOf(el).click();
    el.checked = true;
    await el.updateComplete;
    switchOf(el).click();
    expect(el.checked).toBe(true);
    expect(detail).toEqual([
      { checked: true, label: 'How much should the briefing carry?' },
      { checked: false, label: 'How much should the briefing carry?' },
    ]);
  });

  it('is a native button, so Space and Enter both activate it without a key handler', async () => {
    // A hand-rolled keydown handler is how the two keys drift apart; the
    // element type is the guarantee, so assert the element type.
    const el = await mount();
    expect(switchOf(el).tagName).toBe('BUTTON');
    expect(switchOf(el).getAttribute('type')).toBe('button');
  });

  it('cannot submit a surrounding native form', async () => {
    const form = document.createElement('form');
    const el = await mount();
    form.append(el);
    let submissions = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submissions += 1;
    });
    switchOf(el).click();
    expect(switchOf(el).type).toBe('button');
    expect(submissions).toBe(0);
  });

  it.each([{ disabled: true }, { readOnly: true }])(
    'keeps the confirmed position and emits nothing when locked by %o',
    async (props) => {
      const el = await mount(props);
      const detail: unknown[] = [];
      el.addEventListener('aui-toggle-change', (event) => detail.push((event as CustomEvent).detail));
      switchOf(el).click();
      expect(el.checked).toBe(false);
      expect(detail).toEqual([]);
    },
  );

  it('keeps readonly switches focusable and names that semantic explicitly', async () => {
    const el = await mount({ readOnly: true });
    expect(switchOf(el).disabled).toBe(false);
    expect(switchOf(el).getAttribute('aria-readonly')).toBe('true');
  });

  it('does not accumulate activation handlers across disconnect and reconnect', async () => {
    const el = await mount();
    const detail: unknown[] = [];
    el.addEventListener('aui-toggle-change', (event) => detail.push((event as CustomEvent).detail));
    el.remove();
    document.body.append(el);
    await el.updateComplete;
    switchOf(el).click();
    expect(detail).toEqual([{ checked: true, label: 'How much should the briefing carry?' }]);
  });

  it('describes the switch from the description, and omits the reference when there is none', async () => {
    const described = await mount({ description: 'Broad context includes background.' });
    expect(switchOf(described).getAttribute('aria-describedby')).toBe('toggle-description');
    expect(text(described, '.description')).toBe('Broad context includes background.');

    const bare = await mount({ description: '' });
    expect(switchOf(bare).hasAttribute('aria-describedby')).toBe(false);
    expect(bare.shadowRoot?.querySelector('.description')?.hasAttribute('hidden')).toBe(true);
  });

  it('hides the switch and announces the designed state when not ready', async () => {
    for (const state of ['empty', 'error', 'offline'] as const) {
      const el = await mount({ state });
      expect(switchOf(el).hasAttribute('hidden'), `${state} showed the switch`).toBe(true);
      expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
      expect(text(el, '.state-title')).not.toBe('');
    }
  });

  it('keeps the switch as an unreachable spacer while loading, so the box is the switch\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the switch stays in flow so the row does not grow the moment
    // it starts loading, hidden from readers and the tab order because it is
    // last render's position, not this one's.
    const el = await mount({ state: 'loading' });
    expect(switchOf(el).hasAttribute('hidden')).toBe(false);
    const spacer = switchOf(el).closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state-keep.state-reserved > .state[data-kind="loading"]')).not.toBeNull();
    expect(text(el, '.state-title')).not.toBe('');
  });

  it('keeps the switch on screen while streaming, disabled, and refuses a press', async () => {
    const el = await mount({ state: 'streaming', checked: false });
    expect(switchOf(el).hasAttribute('hidden')).toBe(false);
    expect(switchOf(el).disabled).toBe(true);
    let proposals = 0;
    el.addEventListener('aui-toggle-change', () => (proposals += 1));
    switchOf(el).click();
    expect(proposals).toBe(0);
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'on' as Toggle['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it.each([{ label: '   ' }, { onLabel: '' }, { offLabel: '' }])(
    'renders an honest error for an incomplete ready contract: %o',
    async (props) => {
      const el = await mount(props);
      expect(el.shadowRoot?.querySelector('.switch')?.hasAttribute('hidden')).toBe(true);
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    },
  );
});

describe('Toggle entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ToggleEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ToggleEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('projects no children — a switch is its own content', () => {
    expect(ToggleEntry.acceptsChildren).toBe(false);
  });

  it('emits a position, never a decision — the consent boundary this component sits behind', () => {
    // Answer capture may own its control; consent may not. See the class
    // comment and this repo's issue #18: an approve/decline pair belongs in
    // ActionCard, projected from the host's light DOM.
    expect(Object.keys(ToggleEntry.events)).toEqual(['ToggleChange']);
    expect(Object.keys(ToggleEntry.events.ToggleChange!.detail.shape)).toEqual(['checked', 'label']);
  });

  it('bounds generated text and rejects blank labels', () => {
    const base = ToggleEntry.preview!.props;
    expect(ToggleEntry.props.safeParse({ ...base, label: '   ' }).success).toBe(false);
    expect(ToggleEntry.props.safeParse({ ...base, label: 'x'.repeat(201) }).success).toBe(false);
    expect(ToggleEntry.props.safeParse({ ...base, onLabel: 'x'.repeat(101) }).success).toBe(false);
    expect(ToggleEntry.props.safeParse({ ...base, description: 'x'.repeat(501) }).success).toBe(false);
  });
});

describe('Toggle stylesheet', () => {
  it('retains focus, forced-colors, disabled, and reduced-motion contracts', async () => {
    const el = await mount();
    const stylesheet = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    expect(stylesheet).toContain(':focus-visible');
    expect(stylesheet).toContain('forced-colors');
    expect(stylesheet).toContain('[disabled]');
    expect(stylesheet).toContain('prefers-reduced-motion');
  });
});

/**
 * The designed states carry SHAPE, not only words: a mark per state, read from
 * the DOM this component actually renders.
 */
describe('Toggle designed-state shape', () => {
  it('draws the switch panel while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    // One panel, the switch card's own box (it is laid over the real switch).
    expect(skeleton?.querySelectorAll('.sk-block').length).toBe(1);
    // No second line: a switch with no description renders no description
    // paragraph when it is ready, so a line here would stand for nothing.
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(0);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('adds the description line to the silhouette only when there is a description', async () => {
    const el = await mount({
      state: 'loading',
      description: 'Broad context includes background you did not ask for.',
    });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-block').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(1);
    expect(skeleton?.textContent?.trim()).toBe('');
    // And the second line stands for a paragraph this switch really renders.
    el.state = 'ready';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.description')?.hasAttribute('hidden')).toBe(false);
  });

  it('shows the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
  });

  it('marks offline stale and hides a position that may already be wrong', async () => {
    const el = await mount({ state: 'offline', checked: true });
    expect(el.shadowRoot?.querySelector('.state-stale')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.switch')?.hasAttribute('hidden')).toBe(true);
  });
});
