import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './collision-resolver.js';
import { CollisionResolver, CollisionResolverEntry } from './collision-resolver.js';
import { disableDevWarnings, enableDevWarnings } from '@ahling_dev/agent-ui-core';

async function mount(props: Partial<CollisionResolver> = {}): Promise<CollisionResolver> {
  const el = document.createElement('aui-collision-resolver') as CollisionResolver;
  Object.assign(
    el,
    {
      collisionKey: 'collision-1',
      itemName: 'Q3 pricing model.xlsx',
      classification: 'exact-duplicate',
      evidence: [],
      state: 'ready',
    },
    props,
  );
  document.body.append(el);
  await el.updateComplete;
  return el;
}

/**
 * `ready` renders `.card` directly, with no `.state` block at all; every
 * other kind renders the shared `.state[data-kind]` block and no `.card`
 * (`SurfaceElement`'s routing — see `renderStateView`).
 */
function stateKind(el: CollisionResolver): string | null {
  if (el.shadowRoot?.querySelector('.card')) return 'ready';
  return el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind') ?? null;
}

function slotEl(el: CollisionResolver, name: string): Element | null {
  return el.shadowRoot?.querySelector(`slot[name="${name}"]`) ?? null;
}

function comparisonContainer(el: CollisionResolver): Element | null {
  return el.shadowRoot?.querySelector('.comparison') ?? null;
}

describe('CollisionResolver element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders exact-duplicate ready only with proven content-verified evidence', async () => {
    const proven = await mount({
      classification: 'exact-duplicate',
      evidence: [{ kind: 'content-verified', strength: 'proven' }],
    });
    expect(stateKind(proven)).toBe('ready');

    const unverified = await mount({
      classification: 'exact-duplicate',
      evidence: [{ kind: 'content-signature', strength: 'candidate' }],
    });
    expect(stateKind(unverified)).toBe('error');
  });

  it('renders filename-collision ready only with proven same-name evidence', async () => {
    const proven = await mount({
      classification: 'filename-collision',
      evidence: [{ kind: 'same-name', strength: 'proven' }],
    });
    expect(stateKind(proven)).toBe('ready');

    const unproven = await mount({
      classification: 'filename-collision',
      evidence: [{ kind: 'same-name', strength: 'candidate' }],
    });
    expect(stateKind(unproven)).toBe('error');
  });

  it('renders concurrent-edit ready only with proven version-mismatch evidence', async () => {
    const proven = await mount({
      classification: 'concurrent-edit',
      evidence: [{ kind: 'version-mismatch', strength: 'proven' }],
    });
    expect(stateKind(proven)).toBe('ready');

    const missing = await mount({
      classification: 'concurrent-edit',
      evidence: [{ kind: 'signal-unavailable', strength: 'unavailable' }],
    });
    expect(stateKind(missing)).toBe('error');
  });

  it('falls to empty when ready is requested with no evidence at all', async () => {
    const el = await mount({ classification: 'exact-duplicate', evidence: [] });
    expect(stateKind(el)).toBe('empty');
  });

  it('exposes exactly the two resolution slots for each classification, and no others', async () => {
    const exact = await mount({
      classification: 'exact-duplicate',
      evidence: [{ kind: 'content-verified', strength: 'proven' }],
    });
    expect(slotEl(exact, 'resolution-skip')).not.toBeNull();
    expect(slotEl(exact, 'resolution-keep-both')).not.toBeNull();
    expect(slotEl(exact, 'resolution-replace')).toBeNull();
    expect(slotEl(exact, 'resolution-overwrite')).toBeNull();

    const filename = await mount({
      classification: 'filename-collision',
      evidence: [{ kind: 'same-name', strength: 'proven' }],
    });
    expect(slotEl(filename, 'resolution-separately-named-copy')).not.toBeNull();
    expect(slotEl(filename, 'resolution-replace')).not.toBeNull();
    expect(slotEl(filename, 'resolution-skip')).toBeNull();

    const concurrent = await mount({
      classification: 'concurrent-edit',
      evidence: [{ kind: 'version-mismatch', strength: 'proven' }],
    });
    expect(slotEl(concurrent, 'resolution-review-difference')).not.toBeNull();
    expect(slotEl(concurrent, 'resolution-overwrite')).not.toBeNull();
    const comparison = comparisonContainer(concurrent);
    expect(comparison?.hasAttribute('hidden')).toBe(false);
  });

  it('hides the comparison slot outside concurrent-edit, rather than acting on it', async () => {
    const el = await mount({
      classification: 'exact-duplicate',
      evidence: [{ kind: 'content-verified', strength: 'proven' }],
    });
    expect(comparisonContainer(el)?.hasAttribute('hidden')).toBe(true);
  });

  it('never renders its own button and never declares a resolve event', async () => {
    const el = await mount({
      classification: 'exact-duplicate',
      evidence: [{ kind: 'content-verified', strength: 'proven' }],
    });
    expect(el.shadowRoot?.querySelector('button')).toBeNull();
    expect(Object.keys(CollisionResolverEntry.events)).toEqual([]);
  });

  it('a resolution control assigned to a slot the classification does not expose does not render', async () => {
    const el = await mount({
      classification: 'exact-duplicate',
      evidence: [{ kind: 'content-verified', strength: 'proven' }],
    });
    const button = document.createElement('button');
    button.slot = 'resolution-overwrite';
    button.textContent = 'Overwrite';
    el.append(button);
    await el.updateComplete;
    // No `slot[name="resolution-overwrite"]` exists for this classification at
    // all (asserted directly, not through `assignedSlot` — happy-dom returns
    // `undefined` rather than `null` for an unassigned node, which would pass
    // this check regardless of whether the slot existed).
    expect(el.shadowRoot?.querySelector('slot[name="resolution-overwrite"]')).toBeNull();
  });

  describe('development warnings', () => {
    let warn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      disableDevWarnings();
      warn.mockRestore();
    });

    it('warns when nothing is projected into either resolution slot', async () => {
      enableDevWarnings();
      await mount({
        classification: 'exact-duplicate',
        evidence: [{ kind: 'content-verified', strength: 'proven' }],
      });
      await Promise.resolve();

      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain(
        'aui-collision-resolver (missing-resolutions)',
      );
    });

    it('stays silent when a resolution control is projected', async () => {
      enableDevWarnings();
      const el = document.createElement('aui-collision-resolver') as CollisionResolver;
      const button = document.createElement('button');
      button.slot = 'resolution-skip';
      button.textContent = 'Skip';
      el.append(button);
      Object.assign(el, {
        collisionKey: 'collision-1',
        itemName: 'Q3 pricing model.xlsx',
        classification: 'exact-duplicate',
        evidence: [{ kind: 'content-verified', strength: 'proven' }],
        state: 'ready',
      });
      document.body.append(el);
      await el.updateComplete;
      await Promise.resolve();

      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('rejects a blank item name or collision key instead of rendering an unnamed collision', async () => {
    for (const props of [{ itemName: '   ' }, { collisionKey: '' }]) {
      const el = await mount({
        classification: 'exact-duplicate',
        evidence: [{ kind: 'content-verified', strength: 'proven' }],
        ...props,
      });
      expect(stateKind(el)).toBe('error');
    }
  });

  it('reserves the ready box while loading, but keeps it inert and hidden rather than half-shown', async () => {
    const el = await mount({
      classification: 'exact-duplicate',
      evidence: [{ kind: 'content-verified', strength: 'proven' }],
      state: 'loading',
    });
    const spacer = el.shadowRoot?.querySelector('.state-keep-content');
    expect(spacer).not.toBeNull();
    expect(spacer?.querySelector('.card')).not.toBeNull();
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('loading');
  });

  it('reserves the same box while streaming, and keeps it inert too — evidence still arriving is never half-shown next to a resolution slot', async () => {
    const el = await mount({
      classification: 'exact-duplicate',
      evidence: [{ kind: 'content-verified', strength: 'proven' }],
      state: 'streaming',
    });
    const spacer = el.shadowRoot?.querySelector('.state-keep-content');
    expect(spacer).not.toBeNull();
    expect(spacer?.querySelector('.card')).not.toBeNull();
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('streaming');
  });

  it('renders no chrome at all for empty, error, or offline — those are destinations, not placeholders', async () => {
    for (const state of ['empty', 'error', 'offline'] as const) {
      const el = await mount({
        classification: 'exact-duplicate',
        evidence: [{ kind: 'content-verified', strength: 'proven' }],
        state,
      });
      expect(el.shadowRoot?.querySelector('.card'), state).toBeNull();
      expect(el.shadowRoot?.querySelector('slot'), state).toBeNull();
    }
  });
});

describe('CollisionResolver entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(CollisionResolverEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(CollisionResolverEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('accepts projected children for the resolution and comparison slots', () => {
    expect(CollisionResolverEntry.acceptsChildren).toBe(true);
  });

  it('never resolves anything itself: no events at all', () => {
    expect(Object.keys(CollisionResolverEntry.events)).toEqual([]);
  });
});
