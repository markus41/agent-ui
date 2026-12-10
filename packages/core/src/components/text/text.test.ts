import { afterEach, describe, expect, it } from 'vitest';
import { Text } from './text.js';

afterEach(() => {
  document.body.replaceChildren();
});

describe('Text', () => {
  it('renders a plain paragraph and preserves it while offline', async () => {
    const copy = 'Only rows with a score < 4 & an email need another check.';
    const element = new Text();
    element.text = copy;
    element.state = 'offline';
    document.body.append(element);
    await element.updateComplete;

    const paragraph = element.shadowRoot?.querySelector('p[part="root"]');
    expect(paragraph?.textContent).toBe(copy);
    expect(paragraph?.childElementCount).toBe(0);
    expect(element.shadowRoot?.querySelector('[part="state"]')?.textContent).toContain('Text offline');
  });
});
