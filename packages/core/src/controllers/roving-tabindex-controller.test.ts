import { describe, it, expect } from 'vitest';
import { LitElement } from 'lit';
import { customElement } from 'lit/decorators.js';
import { RovingTabindexController, type RovingOrientation } from './roving-tabindex-controller.js';

@customElement('roving-test-host')
class RovingTestHost extends LitElement {}

function host(): RovingTestHost {
  const el = document.createElement('roving-test-host') as RovingTestHost;
  document.body.append(el);
  return el;
}

function controller(orientation: RovingOrientation, dir?: string): RovingTabindexController {
  const el = host();
  if (dir !== undefined) el.setAttribute('dir', dir);
  return new RovingTabindexController(el, { orientation });
}

/** A real key press: `cancelable` is what makes `defaultPrevented` meaningful. */
function press(key: string): KeyboardEvent {
  return new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
}

describe('RovingTabindexController', () => {
  it('clamps a stale index into the current collection', () => {
    // The defect a roving index introduces is a composite with ZERO members at
    // tabindex="0" -- one Tab cannot enter at all. Clamping is what prevents it
    // when a host swaps the collection under an open composite.
    const roving = controller('vertical');
    expect(roving.clamp(9, 4)).toBe(3);
    expect(roving.clamp(-2, 4)).toBe(0);
    expect(roving.clamp(2, 4)).toBe(2);
  });

  it('clamps to 0 for an empty collection rather than to -1', () => {
    expect(controller('vertical').clamp(3, 0)).toBe(0);
  });

  it('moves on the vertical axis and wraps at both ends', () => {
    const roving = controller('vertical');
    expect(roving.targetFor(press('ArrowDown'), 0, 4)).toBe(1);
    expect(roving.targetFor(press('ArrowUp'), 1, 4)).toBe(0);
    // Wrapping backwards off the first member lands on the last, not nowhere.
    expect(roving.targetFor(press('ArrowUp'), 0, 4)).toBe(3);
    expect(roving.targetFor(press('ArrowDown'), 3, 4)).toBe(0);
  });

  it('jumps to the ends with Home and End on either axis', () => {
    for (const orientation of ['vertical', 'horizontal'] as const) {
      const roving = controller(orientation);
      expect(roving.targetFor(press('Home'), 2, 4)).toBe(0);
      expect(roving.targetFor(press('End'), 1, 4)).toBe(3);
    }
  });

  it('leaves the other axis entirely alone, so its container still sees the key', () => {
    // A composite that swallowed both axes would take keys away from whatever
    // contains it, and nothing would say so.
    const vertical = controller('vertical');
    const sideways = press('ArrowRight');
    expect(vertical.targetFor(sideways, 0, 4)).toBeNull();
    expect(sideways.defaultPrevented).toBe(false);

    const horizontal = controller('horizontal');
    const downward = press('ArrowDown');
    expect(horizontal.targetFor(downward, 0, 4)).toBeNull();
    expect(downward.defaultPrevented).toBe(false);
  });

  it('reverses the horizontal arrows in RTL, read from the host element', () => {
    // Resolved through the HOST, never a hardcoded sign: passing a different
    // element would silently resolve direction against the wrong subtree.
    const rtl = controller('horizontal', 'rtl');
    expect(rtl.targetFor(press('ArrowRight'), 1, 3)).toBe(0);
    expect(rtl.targetFor(press('ArrowLeft'), 0, 3)).toBe(1);

    const ltr = controller('horizontal', 'ltr');
    expect(ltr.targetFor(press('ArrowRight'), 1, 3)).toBe(2);
    expect(ltr.targetFor(press('ArrowLeft'), 1, 3)).toBe(0);
  });

  it('prevents the default for a key it answered, and only for those', () => {
    // Otherwise Home/End and the arrows scroll the page out from under the
    // list a person is walking.
    const roving = controller('vertical');
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
      const event = press(key);
      roving.targetFor(event, 0, 4);
      expect(event.defaultPrevented).toBe(true);
    }
    const untouched = press('Enter');
    expect(roving.targetFor(untouched, 0, 4)).toBeNull();
    expect(untouched.defaultPrevented).toBe(false);
  });

  it('answers nothing for an empty collection, without preventing the key', () => {
    const roving = controller('vertical');
    const event = press('ArrowDown');
    expect(roving.targetFor(event, 0, 0)).toBeNull();
    expect(event.defaultPrevented).toBe(false);
  });
});
