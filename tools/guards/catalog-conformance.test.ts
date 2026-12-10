import { describe, it, expect, beforeAll } from 'vitest';
import { z } from 'zod';
import { getCatalog, CATALOG_ID, type CatalogEntry } from '@ahling_dev/agent-ui-core';
import { isA2UIEligible } from '@ahling_dev/agent-ui-a2ui';
import {
  findMissingDescriptions,
  findUndescribedProps,
  findMissingRenderers,
  findDanglingReplacements,
  findInvalidDeprecationWindows,
  findUnknownAlternatives,
} from './manifest-predicates.js';
import { loadRealCatalog } from './load-real-components.js';

/** A valid deprecation window, overridden per planted violation below. */
function window(
  overrides: Partial<NonNullable<CatalogEntry['deprecated']>> = {},
): NonNullable<CatalogEntry['deprecated']> {
  return { replacedBy: 'NewCard', since: '0.6.0', removeAfter: '0.8.0', ...overrides };
}

describe('catalog conformance guard', () => {
  // Loads every real component's module for its registerComponent() side
  // effect (see load-real-components.ts for why production code doesn't do this
  // itself). getCatalog() below reflects the real, non-vacuous catalog --
  // empty only for as long as components/ actually has none in it.
  beforeAll(loadRealCatalog);

  it('every entry has a description', () => {
    const missing = findMissingDescriptions(getCatalog());
    expect(missing, `no description: ${missing.join(', ')}`).toEqual([]);
  });

  it('every prop of every entry has a .describe()', () => {
    const failures = findUndescribedProps(getCatalog());
    expect(failures, `undescribed props: ${failures.join(', ')}`).toEqual([]);
  });

  it('every entry has a renderer', () => {
    const missing = findMissingRenderers(getCatalog());
    expect(missing, `no renderer: ${missing.join(', ')}`).toEqual([]);
  });

  it('every deprecated entry points at a replacement that exists', () => {
    const dangling = findDanglingReplacements(getCatalog());
    expect(dangling, `dangling replacements: ${dangling.join(', ')}`).toEqual([]);
  });

  it('every deprecated entry carries a window a consumer can plan against', () => {
    const invalid = findInvalidDeprecationWindows(getCatalog());
    expect(
      invalid,
      `invalid deprecation windows: ${invalid.join(', ')}\n` +
        'See UPGRADING.md "Deprecation window": at least two minor releases or ninety days.',
    ).toEqual([]);
  });

  it('every alternatives pointer names an entry that exists', () => {
    const unknown = findUnknownAlternatives(getCatalog());
    expect(unknown, `unknown alternatives: ${unknown.join(', ')}`).toEqual([]);
  });

  it('pins the catalog id so a rename is a deliberate act', () => {
    expect(CATALOG_ID).toBe('aui://agent-ui/v1');
  });

  // getCatalog() is non-vacuous now (see beforeAll above), but only for
  // whatever's actually registered under components/ -- these discrimination
  // cases prove the predicates themselves work regardless of what that is.
  // Built from CatalogEntry-shaped objects held only in memory -- nothing is
  // registered into the real catalog and no fixture files are created.
  it('flags an entry with no description', () => {
    expect(findMissingDescriptions([{ name: 'ProbeCard', description: '   ' }])).toEqual(['ProbeCard']);
  });

  it('accepts an entry with a description', () => {
    expect(
      findMissingDescriptions([{ name: 'ProbeCard', description: 'Renders a single probe value.' }]),
    ).toEqual([]);
  });

  it('flags an entry with an undescribed prop', () => {
    expect(
      findUndescribedProps([{ name: 'ProbeCard', props: z.object({ label: z.string() }) }]),
    ).toEqual(['ProbeCard.label']);
  });

  it('accepts a prop with a .describe()', () => {
    expect(
      findUndescribedProps([
        { name: 'ProbeCard', props: z.object({ label: z.string().describe('The visible label.') }) },
      ]),
    ).toEqual([]);
  });

  it('flags an entry with no renderer', () => {
    expect(
      findMissingRenderers([{ name: 'ProbeCard', render: undefined as never }]),
    ).toEqual(['ProbeCard']);
  });

  it('accepts an entry with a renderer', () => {
    expect(findMissingRenderers([{ name: 'ProbeCard', render: () => 'probe' }])).toEqual([]);
  });

  it('flags a deprecated entry pointing at a non-existent replacement', () => {
    expect(findDanglingReplacements([{ name: 'OldCard', deprecated: window() }])).toEqual([
      'OldCard -> NewCard',
    ]);
  });

  it('accepts a deprecated entry whose replacement exists in the catalog', () => {
    expect(
      findDanglingReplacements([{ name: 'OldCard', deprecated: window() }, { name: 'NewCard' }]),
    ).toEqual([]);
  });

  // The planted violations that prove the deprecation-window guard is not
  // vacuous. The real catalog deprecates nothing today, so without these the
  // guard would pass over an empty set forever.
  it('flags a deprecation whose removeAfter is not after its since', () => {
    expect(
      findInvalidDeprecationWindows([
        { name: 'OldCard', deprecated: window({ since: '0.8.0', removeAfter: '0.6.0' }) },
      ]),
    ).toEqual(['OldCard removeAfter "0.6.0" is not after since "0.8.0"']);
  });

  it('flags a deprecation whose window is a single version repeated', () => {
    expect(
      findInvalidDeprecationWindows([
        { name: 'OldCard', deprecated: window({ since: '0.6.0', removeAfter: '0.6.0' }) },
      ]),
    ).toHaveLength(1);
  });

  it('flags a deprecation whose ends are neither two versions nor two ISO dates', () => {
    expect(
      findInvalidDeprecationWindows([
        { name: 'OldCard', deprecated: window({ since: '0.6.0', removeAfter: '2027-01-01' }) },
        { name: 'OtherCard', deprecated: window({ since: 'soon', removeAfter: 'later' }) },
      ]),
    ).toHaveLength(2);
  });

  it('flags a deprecation missing an end, even past a cast', () => {
    const deprecated = { replacedBy: 'NewCard', removeAfter: '0.8.0' } as NonNullable<
      CatalogEntry['deprecated']
    >;
    expect(findInvalidDeprecationWindows([{ name: 'OldCard', deprecated }])).toEqual([
      'OldCard is deprecated without since',
    ]);
  });

  it.each([
    ['two minor versions apart', window({ since: '0.6.0', removeAfter: '0.8.0' })],
    ['two ISO dates ninety days apart', window({ since: '2026-09-03', removeAfter: '2026-12-02' })],
  ])('accepts a window declared as %s', (_label, deprecated) => {
    expect(findInvalidDeprecationWindows([{ name: 'OldCard', deprecated }])).toEqual([]);
  });

  it('accepts an entry that is not deprecated at all', () => {
    expect(findInvalidDeprecationWindows([{ name: 'ProbeCard' }])).toEqual([]);
  });

  it('flags an alternatives pointer at an entry that does not exist', () => {
    expect(
      findUnknownAlternatives([
        { name: 'ProbeCard', alternatives: ['DataGrid', 'GhostCard'] },
        { name: 'DataGrid' },
      ]),
    ).toEqual(['ProbeCard -> GhostCard']);
  });

  it('accepts alternatives that all name entries in the catalog', () => {
    expect(
      findUnknownAlternatives([
        { name: 'ProbeCard', alternatives: ['DataGrid'] },
        { name: 'DataGrid' },
      ]),
    ).toEqual([]);
  });

  // registerComponent's validate() call now rejects these shapes before they
  // reach the registry (F7's Q2 fix), but the guards that iterate the
  // catalog still have to survive a malformed entry defensively — reporting
  // it as a failure — rather than throwing a TypeError that would abort the
  // whole guard suite instead of naming the offender.
  it('reports, rather than crashes on, an entry with no description at all', () => {
    const entry = { name: 'ProbeCard' } as unknown as Pick<CatalogEntry, 'name' | 'description'>;
    expect(findMissingDescriptions([entry])).toEqual(['ProbeCard']);
  });

  it('reports, rather than crashes on, an entry with no props object at all', () => {
    const entry = { name: 'ProbeCard' } as unknown as Pick<CatalogEntry, 'name' | 'props'>;
    expect(findUndescribedProps([entry])).toEqual(['ProbeCard']);
  });
});

describe('A2UI eligibility on the real catalog', () => {
  beforeAll(loadRealCatalog);

  it('AppHost is not A2UI-eligible — it frames a THIRD PARTY resource under a host-controlled capability grant', () => {
    // The case this field exists for. A model that could pick AppHost off an
    // A2UI catalog would be choosing what runs inside its own sandbox from
    // inside the surface meant to be constraining it. If this ever goes red,
    // someone marked AppHost eligible — that is the finding, not a fixture to
    // update.
    const appHost = getCatalog().find((entry) => entry.name === 'AppHost');
    expect(appHost, 'AppHost is missing from the real catalog entirely').toBeDefined();
    expect(isA2UIEligible(appHost!)).toBe(false);
  });

  it('exactly the entries this repo already treats as A2UI-selectable are marked eligible', () => {
    // scripts/snapshot-a2ui.mts and tools/protocol-acceptance/a2ui-golden-fixtures.test.ts
    // hand-pick ToolCallCard, HonestState, ListRow and Dialog as the real, tested
    // A2UI runtime surface. This assertion is the eligible set the manifest itself
    // declares, restated as data rather than as import lines a reader has to go
    // find. A name added here without also being added there (or vice versa) is
    // worth noticing, not silencing -- PromptComposer is exactly that case today:
    // #268 marks it a2ui-eligible in its entry but ships no runtime golden fixture,
    // so it is eligible without appearing in the two hand-picked replay lists.
    const eligible = getCatalog()
      .filter(isA2UIEligible)
      .map((entry) => entry.name)
      .sort();
    expect(eligible).toEqual(['Dialog', 'HonestState', 'ListRow', 'PromptComposer', 'RichComposer', 'ToolCallCard']);
  });
});
