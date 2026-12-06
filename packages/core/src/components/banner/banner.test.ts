import { describe, it, expect, beforeEach } from 'vitest';
import './banner.js';
import { BANNER_TONES, BannerEntry, type Banner, type BannerTone } from './banner.js';
import { setLocaleContext } from '../../localization.js';

async function mount(props: Partial<Banner> = {}): Promise<Banner> {
  const el = document.createElement('aui-banner') as Banner;
  Object.assign(el, { message: 'A new version is ready to install.', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function query<T extends Element = Element>(el: Banner, selector: string): T | null {
  return el.shadowRoot?.querySelector<T>(selector) ?? null;
}

function text(el: Banner, selector: string): string {
  return query(el, selector)?.textContent?.trim() ?? '';
}

describe('Banner element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('carries its meaning in words', async () => {
    const el = await mount();
    expect(text(el, '.message')).toBe('A new version is ready to install.');
  });

  it('localizes the tone word and dismiss accessible name', async () => {
    const el = await mount({ tone: 'warning', dismissible: true });
    setLocaleContext(el, {
      messages: ({ id, defaultMessage }) => ({
        'banner.tone.warning': 'Aviso',
        'banner.dismiss': 'Descartar este mensaje',
      })[id] ?? defaultMessage,
    });
    await el.updateComplete;
    expect(text(el, '.word')).toBe('Aviso');
    expect(query(el, '.dismiss')?.getAttribute('aria-label')).toBe('Descartar este mensaje');
  });

  it('never renders colour as the only signal — a wordless banner is the error state', async () => {
    const el = await mount({ message: '   ', tone: 'danger' });
    expect(query(el, '.root')).toBeNull();
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('gives every tone its own glyph AND its own word', async () => {
    // Colour is the first signal to disappear — to a colour vision deficiency,
    // to greyscale, to forced colours, to every screen reader. Two tones that
    // differ only in hue have told a large share of readers nothing.
    const glyphs = new Set<string>();
    const words = new Set<string>();
    for (const tone of BANNER_TONES) {
      const el = await mount({ tone });
      glyphs.add(text(el, '.glyph'));
      words.add(text(el, '.word'));
    }
    expect(glyphs.size).toBe(BANNER_TONES.length);
    expect(words.size).toBe(BANNER_TONES.length);
    expect([...glyphs].every((glyph) => glyph !== '')).toBe(true);
  });

  it('keeps the glyph decorative, so the word is what is read aloud', async () => {
    const el = await mount({ tone: 'warning' });
    expect(query(el, '.glyph')?.getAttribute('aria-hidden')).toBe('true');
    expect(text(el, '.word')).toBe('Heads up');
  });

  it('only lets a problem interrupt — warning and danger assert, info and success wait', async () => {
    const roles: Record<BannerTone, string> = { info: '', success: '', warning: '', danger: '' };
    for (const tone of BANNER_TONES) {
      const el = await mount({ tone });
      roles[tone] = query(el, '.root')?.getAttribute('role') ?? '';
    }
    expect(roles).toEqual({
      info: 'status',
      success: 'status',
      warning: 'alert',
      danger: 'alert',
    });
  });

  it('sets data-palette from tone, which is what re-points the eight palette roles', async () => {
    const el = await mount({ tone: 'success' });
    expect(el.getAttribute('data-palette')).toBe('success');
    el.tone = 'danger';
    await el.updateComplete;
    expect(el.getAttribute('data-palette')).toBe('danger');
  });

  it('falls back to info for a tone nobody defined, rather than dropping the palette', async () => {
    const el = await mount({ tone: 'critical' as BannerTone });
    expect(el.getAttribute('data-palette')).toBe('info');
    expect(text(el, '.word')).toBe('Note');
  });

  it('omits the action from the DOM when there is none, rather than hiding it', async () => {
    // A [hidden] button is still a button to every focusable-element query, and
    // one with no label is a control a keyboard user can reach and not identify.
    const el = await mount();
    expect(query(el, '.action')).toBeNull();
    expect(el.shadowRoot?.querySelectorAll('button').length).toBe(0);
  });

  it('reports the action a person pressed', async () => {
    const el = await mount({ actionLabel: 'Restart to finish' });
    const seen: unknown[] = [];
    el.addEventListener('aui-banner-action-activated', (event) =>
      seen.push((event as CustomEvent).detail),
    );

    query<HTMLButtonElement>(el, '.action')!.click();
    expect(seen).toEqual([{ actionLabel: 'Restart to finish' }]);
  });

  it('omits the dismiss control unless a person may put the message away', async () => {
    const el = await mount({ dismissible: false });
    expect(query(el, '.dismiss')).toBeNull();
  });

  it('reports a dismissal carrying the message that was put away', async () => {
    const el = await mount({ dismissible: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-banner-dismissed', (event) =>
      seen.push((event as CustomEvent).detail),
    );

    query<HTMLButtonElement>(el, '.dismiss')!.click();
    expect(seen).toEqual([{ message: 'A new version is ready to install.' }]);
  });

  it('reports dismissal without mutating host-controlled visibility', async () => {
    const el = await mount({ dismissible: true });
    query<HTMLButtonElement>(el, '.dismiss')!.click();
    await el.updateComplete;

    expect(el.dismissible).toBe(true);
    expect(query(el, '.dismiss')).not.toBeNull();
  });

  it('names the dismiss control, whose only visible content is a decorative glyph', async () => {
    const el = await mount({ dismissible: true });
    const dismiss = query(el, '.dismiss');
    expect(dismiss?.getAttribute('aria-label')).toBe('Dismiss this message');
    expect(dismiss?.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it('gives both controls a real keyboard path — native buttons, no negative tabindex', async () => {
    const el = await mount({ actionLabel: 'Restart to finish', dismissible: true });
    const buttons = [...el.shadowRoot!.querySelectorAll('button')];
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.getAttribute('type')).toBe('button');
      expect(button.getAttribute('tabindex')).toBeNull();
    }
  });

  it('reflects tone and dismissible so the recipe rules in its own stylesheet match', async () => {
    const el = await mount({ tone: 'warning', dismissible: true });
    expect(el.getAttribute('tone')).toBe('warning');
    expect(el.hasAttribute('dismissible')).toBe(true);
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'stale' as Banner['state'] });
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('keeps the bar reachable across repeated message updates', async () => {
    const el = await mount();
    const root = query(el, '.root');
    el.message = 'The update is downloading.';
    await el.updateComplete;
    expect(query(el, '.root')).toBe(root);
    expect(text(el, '.message')).toBe('The update is downloading.');
  });

  it('replaces the bar with the offline notice, which is a different fact', async () => {
    const el = await mount({ state: 'offline' });
    expect(query(el, '.root')).toBeNull();
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('draws a skeleton line while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(query(el, '.state-skeleton .sk-line')).not.toBeNull();
  });

  it('keeps the bar as an unreachable spacer while loading, so the box is the bar\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the real bar stays in flow so the surface does not reflow the
    // moment it starts loading, and is `inert` and `aria-hidden` because it
    // is last render's message, not this one's.
    const el = await mount({ state: 'loading' });
    const spacer = query(el, '.root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });

  it('draws the live indicator while streaming, and keeps the bar spacer-only', async () => {
    // A message that might still be half-written is never shown: streaming
    // behaves exactly like loading here, not like the other kept surfaces.
    const el = await mount({ state: 'streaming' });
    expect(query(el, '.state-dots')).not.toBeNull();
    const spacer = query(el, '.root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });
});

describe('Banner entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(BannerEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(BannerEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...BannerEntry.parts].sort()).toEqual(['action', 'dismiss', 'mark', 'message', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('declares both emitted browser events', () => {
    expect(BannerEntry.events.ActionActivated?.browserName).toBe('aui-banner-action-activated');
    expect(BannerEntry.events.Dismissed?.browserName).toBe('aui-banner-dismissed');
  });

  it('offers exactly the four tones the palette layer defines blocks for', () => {
    // Every value here has to be a [data-palette] block in root.css. A fifth
    // tone with no block would silently inherit neutral and look correct in
    // review.
    expect([...BANNER_TONES]).toEqual(['info', 'success', 'warning', 'danger']);
  });

  it('emits every declared part from its own preview payload', async () => {
    // The same equality the parts-contract guard asserts catalog-wide, pinned
    // here so this component fails at its own test rather than only in the
    // sweep it has not been registered into yet.
    const host = document.createElement('div');
    document.body.append(host);
    const el = document.createElement('aui-banner') as Banner;
    Object.assign(el, BannerEntry.preview!.props);
    host.append(el);
    await el.updateComplete;

    const emitted = [...el.shadowRoot!.querySelectorAll('[part]')].map((n) => n.getAttribute('part'));
    // The state block is a DESTINATION, not a placeholder: it is in the DOM
    // only for a non-ready state, and this preview is `ready`, so neither it
    // nor its glyph slot is emitted here.
    expect(emitted.sort()).toEqual(['action', 'dismiss', 'mark', 'message', 'root']);
    host.remove();
  });
});
