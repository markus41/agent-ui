import { afterEach, describe, expect, it } from 'vitest';
import { Meter, MeterEntry } from './meter.js';

afterEach(() => {
  document.body.replaceChildren();
});

describe('Meter', () => {
  it('keeps the measured overage in the reading and bounds the track', async () => {
    const meter = new Meter();
    Object.assign(meter, { label: 'Daily exports', value: 12, max: 10 });
    document.body.append(meter);
    await meter.updateComplete;

    const track = meter.shadowRoot?.querySelector('[role="meter"]');
    expect(track?.getAttribute('aria-label')).toBe('Daily exports');
    expect(track?.getAttribute('aria-valuenow')).toBe('10');
    expect(track?.getAttribute('aria-valuetext')).toBe('12 / 10');
    expect(track?.querySelector<HTMLElement>('[part="fill"]')?.style.inlineSize).toBe('100%');
  });

  it('reports an unavailable measurement without inventing a reading', async () => {
    const meter = new Meter();
    meter.label = 'Archive storage';
    document.body.append(meter);
    await meter.updateComplete;

    expect(meter.shadowRoot?.querySelector('[role="meter"]')).toBeNull();
    expect(meter.shadowRoot?.querySelector('[part="state"]')?.textContent).toContain('Measurement unavailable');
    expect(MeterEntry.props.safeParse({ label: meter.label, value: Infinity, state: 'ready' }).success).toBe(false);
  });

  it('preserves the host palette as a reading crosses its limit', async () => {
    const meter = new Meter();
    Object.assign(meter, { label: 'Daily exports', value: 8, max: 10 });
    meter.setAttribute('data-palette', 'info');
    document.body.append(meter);
    await meter.updateComplete;

    expect(meter.getAttribute('data-palette')).toBe('info');

    meter.value = 12;
    await meter.updateComplete;

    const track = meter.shadowRoot?.querySelector('[role="meter"]');
    expect(meter.getAttribute('data-palette')).toBe('info');
    expect(track?.getAttribute('aria-valuetext')).toBe('12 / 10');
    expect(track?.hasAttribute('data-over-limit')).toBe(true);
  });
});
