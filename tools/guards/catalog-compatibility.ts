import type { CatalogSnapshot } from './catalog-snapshot.js';

/**
 * Enforces spec §5.2 rule 1: additive-only within a `catalogId`.
 *
 * Legal: a new entry, a new OPTIONAL prop, a required prop relaxed to
 * optional, a new event, a new named slot, a new part. Each of those leaves every payload that
 * validated before still validating, and every listener and `::part()`
 * selector that resolved before still resolving.
 *
 * Not legal: removing an entry, removing a prop, renaming anything, adding
 * a REQUIRED prop, removing or renaming an event, changing the browser name
 * an event dispatches under, removing a named slot, or removing a part — each breaks a consumer that
 * used to work. Events, slots and parts are contracts a consumer writes code
 * against (`addEventListener('aui-tool-action')`, `::part(control)`), not
 * documentation, so they are checked here beside props. A2UI versions
 * catalogs by id, so the sanctioned way to do any of them is to mint a new
 * `CATALOG_ID`; old catalogs keep resolving. That is why a changed id clears
 * this check entirely rather than being an exception to it.
 */
export function findBreakingChanges(
  before: CatalogSnapshot,
  after: CatalogSnapshot,
): string[] {
  if (before.catalogId !== after.catalogId) return [];

  const breaks: string[] = [];

  for (const [name, entry] of Object.entries(before.entries)) {
    const now = after.entries[name];
    if (!now) {
      breaks.push(`entry "${name}" was removed — deprecate, never delete, or mint a new catalogId`);
      continue;
    }
    for (const [prop, snapshot] of Object.entries(entry.props)) {
      const nowProp = now.props[prop];
      if (!nowProp) {
        breaks.push(`"${name}.${prop}" was removed — an existing payload sending it would break`);
      } else if (snapshot.optional && !nowProp.optional) {
        breaks.push(`"${name}.${prop}" became required — an existing payload omitting it would break`);
      }
    }

    // `?? {}` and `?? []` keep a snapshot written before events and parts were
    // recorded from reading as "every event removed" — an absent record is
    // nothing known, not nothing there.
    for (const [event, snapshot] of Object.entries(entry.events ?? {})) {
      const nowEvent = (now.events ?? {})[event];
      if (!nowEvent) {
        breaks.push(`"${name}" event "${event}" was removed — an existing listener would go silent`);
      } else if (nowEvent.browserName !== snapshot.browserName) {
        breaks.push(
          `"${name}" event "${event}" now dispatches as "${nowEvent.browserName}" ` +
            `(was "${snapshot.browserName}") — an existing listener would go silent`,
        );
      }
    }

    const nowParts = new Set(now.parts ?? []);
    for (const part of entry.parts ?? []) {
      if (!nowParts.has(part)) {
        breaks.push(`"${name}::part(${part})" was removed — an existing selector would stop matching`);
      }
    }

    const nowSlots = new Set(now.slots ?? []);
    for (const slot of entry.slots ?? []) {
      if (!nowSlots.has(slot)) {
        breaks.push(`"${name}" slot "${slot}" was removed — projected content would stop rendering`);
      }
    }
  }

  // A newly required prop is checked in the other direction: it exists only in
  // `after`, so the loop above cannot see it.
  for (const [name, entry] of Object.entries(after.entries)) {
    const was = before.entries[name];
    if (!was) continue; // a brand-new entry is additive; its props are all new by definition
    for (const [prop, snapshot] of Object.entries(entry.props)) {
      if (!was.props[prop] && !snapshot.optional) {
        breaks.push(`"${name}.${prop}" is new and REQUIRED — add it as optional, or mint a new catalogId`);
      }
    }
  }

  return breaks;
}

/**
 * Detects staleness in the committed snapshot itself: an entry the live
 * catalog has that the committed snapshot does not know about yet.
 *
 * This is deliberately not a `findBreakingChanges` finding, and never should
 * be — the doc comment above is explicit that a brand-new entry is additive
 * and legal within a `catalogId`. What is wrong here is not the catalog; it
 * is that nobody ran `pnpm snapshot:catalog` after adding the entry, so the
 * committed file no longer describes what ships. Left uncaught, that gap is
 * silent: `findBreakingChanges` only ever compares entries both sides agree
 * exist — it walks `before.entries` for removals, and the `after.entries`
 * walk below that only inspects entries `before` already had — so an entry
 * `after` has and `before` does not is invisible to it by construction. The
 * next real removal or rename of that same entry would then be checked
 * against a snapshot that never recorded it, and would read as if the entry
 * never existed rather than as the breaking change it is.
 *
 * Unlike `findBreakingChanges`, a `catalogId` change does NOT clear this
 * check. A changed id is the sanctioned escape hatch for a breaking change —
 * it deliberately stops treating the two catalogs as the same contract. But
 * staleness is a fact about the committed file, not about the contract: a
 * snapshot left behind at the old id is exactly as stale as one left behind
 * at the current id, and it is that stale file — not a compatibility
 * decision — that `pnpm snapshot:catalog` exists to fix. Clearing this check
 * on an id change would hide a forgotten regeneration behind the very rename
 * meant to require one.
 */
export function findSnapshotDrift(before: CatalogSnapshot, after: CatalogSnapshot): string[] {
  const drift: string[] = [];

  for (const name of Object.keys(after.entries)) {
    if (!before.entries[name]) {
      drift.push(
        `entry "${name}" exists in the live catalog but not in the committed snapshot — run ` +
          '`pnpm snapshot:catalog` to regenerate it',
      );
    }
  }

  return drift;
}
