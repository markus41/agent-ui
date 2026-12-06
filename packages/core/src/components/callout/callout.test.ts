import { describe, it, expect, beforeEach } from 'vitest';
import './callout.js';
import { Callout as CalloutClass, CalloutEntry, type Callout } from './callout.js';
import styles from './callout.css?inline';
import { setLocaleContext } from '../../localization.js';

async function mount(props: Partial<Callout> = {}): Promise<Callout> {
  const el = document.createElement('aui-callout') as Callout;
  Object.assign(el, { title: 'What I make of this renewal', ...props });
  el.append(document.createTextNode('The renewal date moved twice this quarter.'));
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function part(el: Callout, name: string): Element | null {
  return el.shadowRoot?.querySelector(`[part~='${name}']`) ?? null;
}

function text(el: Callout, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}


describe('Callout element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('names what the note is about and gives the body a slot to land in', async () => {
    const el = await mount();
    expect(text(el, '.title')).toBe('What I make of this renewal');
    expect(part(el, 'body')?.querySelector('slot')).not.toBeNull();
    expect(part(el, 'root')?.getAttribute('role')).toBe('status');
  });

  it.each([
    ['agent', 'primary'],
    ['info', 'info'],
    ['caution', 'warning'],
  ])('puts the %s tone"s palette on the host, where the palette rules can see it', async (tone, palette) => {
    // On the HOST, not on a node inside the shadow root: [data-palette] rules
    // live in the document's stylesheet and never match inside a shadow tree,
    // while the custom properties they set DO inherit inward.
    const el = await mount({ tone: tone as Callout['tone'] });
    expect(el.dataset['palette']).toBe(palette);
  });

  it('falls back to the agent tone when handed a tone it does not know', async () => {
    const el = await mount({ tone: 'shouting' as Callout['tone'] });
    expect(part(el, 'root')?.getAttribute('data-tone')).toBe('agent');
    expect(el.dataset['palette']).toBe('primary');
  });

  describe('superseded — a retirement, not a fourth colour', () => {
    it('says "No longer current" as text, so the retirement survives a screen reader', async () => {
      const el = await mount({ tone: 'superseded' });
      expect(text(el, '.retired')).toBe('No longer current');
    });

    it('localizes the built-in retirement label', async () => {
      const el = await mount({ tone: 'superseded' });
      setLocaleContext(el, {
        messages: ({ id, defaultMessage }) => id === 'callout.superseded' ? 'Ya no está vigente' : defaultMessage,
      });
      await el.updateComplete;
      expect(text(el, '.retired')).toBe('Ya no está vigente');
    });

    it('drops the palette entirely rather than swapping it for another accent', async () => {
      const el = await mount({ tone: 'superseded' });
      expect(el.hasAttribute('data-palette')).toBe(false);
      expect(part(el, 'root')?.getAttribute('data-tone')).toBe('superseded');
    });

    it('strikes the title and dims the body, in the stylesheet it actually carries', () => {
      // Asserted against the source stylesheet, and separately that the element
      // carries exactly that text: reading rules back out of the shadow root
      // depends on whether the environment supports adoptedStyleSheets, and
      // this claim is about the design, not about happy-dom.
      expect(String(CalloutClass.styles)).toContain(styles);
      expect(styles).toMatch(/\[data-tone='superseded'\]\s*\.title\s*\{[^}]*line-through/);
      expect(styles).toMatch(/\[data-tone='superseded'\]\s*\.body\s*\{[^}]*opacity/);
    });

    it('stops naming the head when there is nothing to strike and nothing to say', async () => {
      const el = await mount({ tone: 'agent', title: '' });
      expect(el.shadowRoot?.querySelector('.head')?.hasAttribute('hidden')).toBe(true);
    });

    it('keeps the head when the title is empty but the note is retired', async () => {
      // The retirement label is the whole point of the head in this tone.
      const el = await mount({ tone: 'superseded', title: '' });
      expect(el.shadowRoot?.querySelector('.head')?.hasAttribute('hidden')).toBe(false);
      expect(text(el, '.retired')).toBe('No longer current');
    });
  });

  it('keeps the note as an unreachable spacer while loading, so the box is the note\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the real note stays in flow so the surface does not reflow the
    // moment it starts loading, and is `inert` and `aria-hidden` because it
    // is last render's words, not this one's.
    const el = await mount({ state: 'loading' });
    const spacer = part(el, 'root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('loading');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'settled' as Callout['state'] });
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
  });

  it('keeps the note live while its tone and title change', async () => {
    const el = await mount();
    const root = part(el, 'root');

    el.tone = 'superseded';
    el.title = 'Retired renewal read';
    await el.updateComplete;
    expect(part(el, 'root')).toBe(root);
    expect(text(el, '.retired')).toBe('No longer current');
  });

  it('keeps the note reachable under offline, beside the stale marker', async () => {
    const el = await mount({ state: 'offline' });
    expect(part(el, 'root')).not.toBeNull();
    expect(part(el, 'root')?.closest('.surface-offline-root')).not.toBeNull();
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('offline');
  });
});

describe('Callout entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(CalloutEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(CalloutEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('projects the note itself as children rather than taking it as a string prop', () => {
    expect(CalloutEntry.acceptsChildren).toBe(true);
  });

  it('emits nothing — commentary carries no decision', () => {
    // A callout that reported anything would be a consent gate wearing a
    // note's clothes. Approvals belong in ActionCard (this repo's issue #18).
    expect(Object.keys(CalloutEntry.events)).toEqual([]);
  });

  it('declares exactly the parts it emits', () => {
    expect([...CalloutEntry.parts].sort()).toEqual(['body', 'root', 'state', 'state-action', 'state-glyph', 'title']);
  });
});


describe('Callout state design', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the title over the note panel while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelector('.sk-line')).not.toBeNull();
    expect(skeleton?.querySelector('.sk-block')).not.toBeNull();
    expect(skeleton?.textContent?.trim()).toBe('');
    expect(part(el, 'root')?.closest('.state-keep-content')?.hasAttribute('inert')).toBe(true);
  });

  it('keeps the note on screen with the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(part(el, 'root')?.closest('.state-keep-content')?.hasAttribute('inert')).toBeFalsy();
    expect(el.shadowRoot?.querySelector('.state .state-dots')).not.toBeNull();
  });

  it('keeps the note under offline and marks it stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(part(el, 'root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state .state-stale:not([hidden])')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('replaces the note in the %s state', async (state) => {
    const el = await mount({ state });
    expect(part(el, 'root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state [part~="state-glyph"]')).not.toBeNull();
  });
});
