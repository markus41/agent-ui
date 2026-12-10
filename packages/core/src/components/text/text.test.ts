import { afterEach, describe, expect, it } from 'vitest';
import { Text } from './text.js';

afterEach(() => document.body.replaceChildren());

describe('Text', () => {
  it('renders a plain paragraph and preserves it while offline', async () => {
    const element = new Text();
    element.text = 'Check the <email> column.';
    element.state = 'offline';
    document.body.append(element);
    await element.updateComplete;

    const paragraph = element.shadowRoot?.querySelector('p[part="root"]');
    expect(paragraph?.textContent).toBe('Check the <email> column.');
    expect(paragraph?.childElementCount).toBe(0);
    expect(element.shadowRoot?.querySelector('[part="state"]')?.textContent).toContain('Text offline');
  });
});
