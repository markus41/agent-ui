import { expect, it, vi } from 'vitest';
import { Disclosure } from './disclosure.js';

it('reports a native toggle and handles removal of its label', async () => {
  const disclosure = new Disclosure();
  disclosure.setAttribute('label', 'Try an example');
  const changed = vi.fn();
  disclosure.addEventListener('aui-disclosure-toggled', changed);
  document.body.append(disclosure);
  try {
    await disclosure.updateComplete;
    const details = disclosure.shadowRoot?.querySelector('details');
    expect(details?.querySelector('summary')?.textContent).toBe('Try an example');
    expect(details).not.toBeNull();
    if (!details) throw new Error('Missing details');
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    expect(disclosure.open).toBe(true);
    expect(changed.mock.calls[0]?.[0].detail).toEqual({ open: true });

    disclosure.removeAttribute('label');
    await disclosure.updateComplete;
    expect(details.querySelector('summary')?.textContent).toBe('Details');
    expect(details.open).toBe(true);
  } finally {
    disclosure.remove();
  }
});
