import { describe, it, expect, beforeAll } from 'vitest';
import { getCatalog, CATALOG_ID } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import {
  snapshotCatalog,
  readSnapshot,
  type CatalogSnapshot,
  type EntrySnapshot,
} from './catalog-snapshot.js';
import { findBreakingChanges, findSnapshotDrift } from './catalog-compatibility.js';

const ID = 'aui://agent-ui/v1';

type EntryShape = {
  props?: Record<string, boolean>;
  events?: Record<string, string>;
  slots?: readonly string[];
  parts?: readonly string[];
};

function entrySnap(shape: EntryShape): EntrySnapshot {
  const props: Record<string, { optional: boolean }> = {};
  for (const [prop, optional] of Object.entries(shape.props ?? {})) props[prop] = { optional };
  const events: Record<string, { browserName: string }> = {};
  for (const [event, browserName] of Object.entries(shape.events ?? {})) {
    events[event] = { browserName };
  }
  return { props, events, slots: [...(shape.slots ?? [])], parts: [...(shape.parts ?? [])] };
}

/** Props-only shorthand: `{ Entry: { propName: isOptional } }`. */
function snap(entries: Record<string, Record<string, boolean>>, catalogId = ID): CatalogSnapshot {
  return shapes(
    Object.fromEntries(Object.entries(entries).map(([name, props]) => [name, { props }])),
    catalogId,
  );
}

/** The full shape, for the event and part cases. */
function shapes(entries: Record<string, EntryShape>, catalogId = ID): CatalogSnapshot {
  const out: Record<string, EntrySnapshot> = {};
  for (const [name, shape] of Object.entries(entries)) out[name] = entrySnap(shape);
  return { catalogId, entries: out };
}

describe('findBreakingChanges — what is legal', () => {
  it.each([
    ['an unchanged catalog', snap({ A: { x: false } }), snap({ A: { x: false } })],
    ['a new entry', snap({ A: { x: false } }), snap({ A: { x: false }, B: { y: false } })],
    ['a new optional prop', snap({ A: { x: false } }), snap({ A: { x: false, y: true } })],
    ['a required prop becoming optional', snap({ A: { x: false } }), snap({ A: { x: true } })],
  ])('permits %s', (_label, before, after) => {
    expect(findBreakingChanges(before, after)).toEqual([]);
  });
});

describe('findBreakingChanges — what is not', () => {
  it('flags a removed entry', () => {
    const breaks = findBreakingChanges(snap({ A: {}, B: {} }), snap({ A: {} }));
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toContain('B');
  });

  it('flags a removed prop', () => {
    const breaks = findBreakingChanges(snap({ A: { x: false, y: false } }), snap({ A: { x: false } }));
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toContain('y');
  });

  it('flags a renamed prop as both a removal and a new required prop', () => {
    // A rename is indistinguishable from a delete plus an add at this level,
    // and both halves are breaking, so it must be reported — not silently
    // netted out to zero because the prop count happens to match.
    const breaks = findBreakingChanges(snap({ A: { oldName: false } }), snap({ A: { newName: false } }));
    expect(breaks).toHaveLength(2);
  });

  it('flags a new REQUIRED prop — an existing payload would stop validating', () => {
    const breaks = findBreakingChanges(snap({ A: { x: false } }), snap({ A: { x: false, y: false } }));
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toContain('y');
  });

  it('flags an optional prop becoming required', () => {
    const breaks = findBreakingChanges(snap({ A: { x: true } }), snap({ A: { x: false } }));
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toContain('x');
  });

  it('reports every breach, not just the first', () => {
    const breaks = findBreakingChanges(snap({ A: { x: false }, B: {} }), snap({ A: {} }));
    expect(breaks).toHaveLength(2);
  });
});

describe('findBreakingChanges — events and parts', () => {
  it.each([
    [
      'a new event',
      shapes({ A: { events: { Selected: 'aui-a-selected' } } }),
      shapes({ A: { events: { Selected: 'aui-a-selected', Cleared: 'aui-a-cleared' } } }),
    ],
    ['a new part', shapes({ A: { parts: ['root'] } }), shapes({ A: { parts: ['root', 'label'] } })],
    ['a new named slot', shapes({ A: { slots: [] } }), shapes({ A: { slots: ['actions'] } })],
    [
      'an entry that gains its first event and part',
      shapes({ A: {} }),
      shapes({ A: { events: { Selected: 'aui-a-selected' }, parts: ['root'] } }),
    ],
  ])('permits %s', (_label, before, after) => {
    expect(findBreakingChanges(before, after)).toEqual([]);
  });

  it('flags a removed event — an existing listener would go silent', () => {
    const breaks = findBreakingChanges(
      shapes({ A: { events: { Selected: 'aui-a-selected', Cleared: 'aui-a-cleared' } } }),
      shapes({ A: { events: { Selected: 'aui-a-selected' } } }),
    );
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toContain('Cleared');
  });

  it('flags a renamed event as a removal', () => {
    const breaks = findBreakingChanges(
      shapes({ A: { events: { Selected: 'aui-a-selected' } } }),
      shapes({ A: { events: { Chosen: 'aui-a-selected' } } }),
    );
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toContain('Selected');
  });

  it('flags a changed browserName even though the semantic key is unchanged', () => {
    // The semantic key is what generated adapters read; the browser name is
    // what a hand-written addEventListener reads. Only the second one changed
    // here, and it is the one a consumer's own code depends on.
    const breaks = findBreakingChanges(
      shapes({ A: { events: { Selected: 'aui-a-selected' } } }),
      shapes({ A: { events: { Selected: 'aui-a-chosen' } } }),
    );
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toContain('aui-a-chosen');
  });

  it('flags a removed part — an existing ::part() selector would stop matching', () => {
    const breaks = findBreakingChanges(
      shapes({ A: { parts: ['root', 'control'] } }),
      shapes({ A: { parts: ['root'] } }),
    );
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toContain('control');
  });

  it('flags a removed named slot — projected content would stop rendering', () => {
    const breaks = findBreakingChanges(
      shapes({ A: { slots: ['attachments', 'toolbar'] } }),
      shapes({ A: { slots: ['toolbar'] } }),
    );
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toContain('attachments');
  });

  it('flags a renamed part as a removal', () => {
    const breaks = findBreakingChanges(
      shapes({ A: { parts: ['control'] } }),
      shapes({ A: { parts: ['knob'] } }),
    );
    expect(breaks).toHaveLength(1);
    expect(breaks[0]).toContain('control');
  });

  it('ignores part order — reordering breaks no selector', () => {
    expect(
      findBreakingChanges(
        shapes({ A: { parts: ['root', 'control'] } }),
        shapes({ A: { parts: ['control', 'root'] } }),
      ),
    ).toEqual([]);
  });

  it('reads a snapshot written before events and parts were recorded as nothing known', () => {
    // A pre-U-060 snapshot has no `events`/`parts` keys at all. That must read
    // as "not recorded", not as "every event and part removed" — otherwise the
    // first run after this change would report the whole catalog as breaking.
    const before = { catalogId: ID, entries: { A: { props: {} } } } as unknown as CatalogSnapshot;
    const after = shapes({ A: { events: { Selected: 'aui-a-selected' }, parts: ['root'] } });
    expect(findBreakingChanges(before, after)).toEqual([]);
  });

  it('still clears everything when the catalog id changes', () => {
    const before = shapes({ A: { events: { Selected: 'aui-a-selected' }, parts: ['root'] } }, ID);
    const after = shapes({ A: {} }, 'aui://agent-ui/v2');
    expect(findBreakingChanges(before, after)).toEqual([]);
  });
});

describe('findBreakingChanges — the CATALOG_ID escape hatch', () => {
  it('permits anything when the catalog id changes — that is what a new id is for', () => {
    const before = snap({ A: { x: false }, B: {} }, ID);
    const after = snap({ C: {} }, 'aui://agent-ui/v2');
    expect(findBreakingChanges(before, after)).toEqual([]);
  });

  it('still enforces when the id is unchanged', () => {
    expect(findBreakingChanges(snap({ A: {} }, ID), snap({}, ID))).toHaveLength(1);
  });
});

describe('findSnapshotDrift', () => {
  it('reports an entry added live but missing from the committed snapshot', () => {
    const drift = findSnapshotDrift(snap({ A: { x: false } }), snap({ A: { x: false }, StatePanel: {} }));
    expect(drift).toHaveLength(1);
    expect(drift[0]).toContain('StatePanel');
    expect(drift[0]).toContain('pnpm snapshot:catalog');
  });

  it('reports nothing when the snapshot already matches', () => {
    expect(findSnapshotDrift(snap({ A: { x: false } }), snap({ A: { x: false } }))).toEqual([]);
  });

  it('does not appear in findBreakingChanges — an addition stays additive, never breaking', () => {
    // #204: the two checks answer different questions and must not be
    // conflated. A new entry is legal within a catalogId (that is the whole
    // point of the additive-only rule), so findBreakingChanges must stay
    // silent about it. The committed snapshot being stale is a separate
    // failure, caught only by findSnapshotDrift.
    const before = snap({ A: { x: false } });
    const after = snap({ A: { x: false }, StatePanel: {} });
    expect(findBreakingChanges(before, after)).toEqual([]);
    expect(findSnapshotDrift(before, after)).toHaveLength(1);
  });

  it('still reports drift when the catalog id changes — a stale snapshot is stale at any id', () => {
    // Unlike findBreakingChanges, a catalogId change is not an escape hatch
    // here. The id change is the sanctioned way to ship a breaking change;
    // it says nothing about whether the committed file has been regenerated
    // to match what actually ships. A snapshot left behind at the old id is
    // exactly as stale as one left behind at the current id.
    const before = snap({ A: { x: false } }, ID);
    const after = snap({ A: { x: false }, StatePanel: {} }, 'aui://agent-ui/v2');
    expect(findSnapshotDrift(before, after)).toHaveLength(1);
  });
});

describe('the real catalog against its committed snapshot', () => {
  beforeAll(loadRealCatalog);

  it('has entries — a vacuous comparison would pass forever', () => {
    expect(getCatalog().length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(readSnapshot().entries).length).toBeGreaterThanOrEqual(5);
  });

  it('is snapshotted against the current catalog id — otherwise the comparison is inert', () => {
    // findBreakingChanges returns [] on an id mismatch, by design: a new id is
    // how a breaking change is sanctioned. The cost is that a snapshot left
    // behind at an older id disables the guard silently and permanently. This
    // is the assertion that makes a forgotten `pnpm snapshot:catalog` loud.
    expect(readSnapshot().catalogId).toBe(CATALOG_ID);
  });

  it('is additive-only against the committed snapshot', () => {
    const breaks = findBreakingChanges(readSnapshot(), snapshotCatalog(getCatalog(), CATALOG_ID));
    expect(
      breaks,
      `Breaking change inside ${CATALOG_ID}:\n${breaks.join('\n')}\n\n` +
        'Adding an entry or an OPTIONAL prop is fine — run `pnpm snapshot:catalog`.\n' +
        'Removing or renaming anything, or adding a REQUIRED prop, needs a new CATALOG_ID.',
    ).toEqual([]);
  });

  it('has no drift against the committed snapshot — #204', () => {
    // findBreakingChanges alone cannot catch this: a live entry that is
    // missing from the committed snapshot is additive, not breaking, so the
    // assertion above stays green while the snapshot quietly goes stale.
    // findSnapshotDrift is the check that makes that staleness loud.
    const drift = findSnapshotDrift(readSnapshot(), snapshotCatalog(getCatalog(), CATALOG_ID));
    expect(
      drift,
      `Committed snapshot is stale:\n${drift.join('\n')}\n\n` + 'Run `pnpm snapshot:catalog` to regenerate it.',
    ).toEqual([]);
  });
});
