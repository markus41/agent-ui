import { afterEach, describe, it, expect } from 'vitest';
import { KeyChord, KeyChordEntry } from './key-chord.js';

afterEach(() => document.body.replaceChildren());

describe('KeyChord', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(KeyChordEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(KeyChordEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('exposes one spoken binding while drawing the supplied platform keys', async () => {
    const chord = new KeyChord();
    chord.keys = [{ label: '⌘', spoken: 'Command' }, { label: 'K', spoken: 'K' }];
    document.body.append(chord);
    await chord.updateComplete;
    expect(chord.shadowRoot?.querySelector('.spoken')?.textContent).toBe('Command plus K');
    expect(chord.shadowRoot?.querySelector('.keys')?.getAttribute('aria-hidden')).toBe('true');
    expect([...chord.shadowRoot?.querySelectorAll('.keys kbd') ?? []].map(key => key.textContent)).toEqual(['⌘', 'K']);
    chord.kind = 'sequence';
    await chord.updateComplete;
    expect(chord.shadowRoot?.querySelector('.spoken')?.textContent).toBe('Command, then K');
  });
});
