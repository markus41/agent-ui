import { afterEach, describe, it, expect } from 'vitest';
import { TerminalOutput, TerminalOutputEntry } from './terminal-output.js';

afterEach(() => document.body.replaceChildren());

describe('TerminalOutput', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(TerminalOutputEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(TerminalOutputEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('renders output as text and focuses the requested loaded line', async () => {
    const output = new TerminalOutput();
    output.firstLine = 221;
    output.lines = [{ text: '<strong>Error</strong>', failure: true }, { text: 'Validation complete' }];
    document.body.append(output);
    await output.updateComplete;
    const line = output.shadowRoot?.querySelector('[data-line="221"]');
    expect(line?.textContent).toContain('<strong>Error</strong>');
    expect(line?.querySelector('strong')).toBeNull();
    expect(line?.getAttribute('part')).toContain('failure');
    expect(output.revealLine(221, true)).toBe(true);
    expect(output.shadowRoot?.activeElement).toBe(line);
    expect(output.revealLine(225, true)).toBe(false);
  });
});
