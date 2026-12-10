import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CatalogEntry } from '@ahling_dev/agent-ui-core';
import { REPO_ROOT } from './source-scan.js';

/**
 * A deliberately shallow record of the catalog's shape: entry names, prop
 * names and whether each prop may be omitted, event keys and the browser name
 * each dispatches under, and the parts each entry exposes.
 *
 * Props are not the whole public contract. A consumer listens for
 * `aui-tool-action`, projects into named slots and writes `::part(control)`
 * selectors exactly as it sends props, so removing one breaks them the same
 * way removing a prop does — and until those were recorded here, each could
 * ship inside an unchanged CATALOG_ID with the guard green.
 *
 * Shallow on purpose. A snapshot that captured full Zod types would fail on a
 * widened enum, a loosened refinement, or a reworded description — all of
 * which are additive and legal — and the fix for each would be "regenerate
 * the snapshot". A guard people regenerate routinely stops being read, and a
 * snapshot nobody reads catches nothing. Name and optionality are exactly the
 * two facts a consumer's payload depends on.
 */
export type PropSnapshot = { readonly optional: boolean };
/**
 * An event is recorded by its semantic key and the browser name it dispatches
 * under — the two facts a listener depends on. Its detail shape is left out
 * for the same reason a prop's Zod type is: widening a detail field is
 * additive, and a snapshot that failed on it would be regenerated so often it
 * would stop being read.
 */
export type EventSnapshot = { readonly browserName: string };
export type EntrySnapshot = {
  readonly props: Readonly<Record<string, PropSnapshot>>;
  readonly events: Readonly<Record<string, EventSnapshot>>;
  /** Named light-DOM composition regions, sorted. */
  readonly slots: readonly string[];
  /**
   * The CSS Shadow Parts contract, sorted. Sorted rather than declaration-
   * ordered because reordering `parts` breaks nobody — `::part(x)` does not
   * care where in the array `x` sat — so ordering it by declaration would
   * turn a no-op edit into a snapshot diff.
   */
  readonly parts: readonly string[];
};
export type CatalogSnapshot = {
  readonly catalogId: string;
  readonly entries: Readonly<Record<string, EntrySnapshot>>;
};

export const SNAPSHOT_PATH = join(REPO_ROOT, 'tools/guards/catalog-snapshot.json');

function sortedKeys<T>(record: Record<string, T>): Record<string, T> {
  // Stable key order so regenerating the snapshot produces a diff a human can
  // read, rather than a reordering that hides the one real change inside it.
  const out: Record<string, T> = {};
  for (const key of Object.keys(record).sort()) out[key] = record[key]!;
  return out;
}

export function snapshotCatalog(
  entries: readonly CatalogEntry[],
  catalogId: string,
): CatalogSnapshot {
  const result: Record<string, EntrySnapshot> = {};
  for (const entry of entries) {
    const props: Record<string, PropSnapshot> = {};
    for (const [name, schema] of Object.entries(entry.props.shape)) {
      // isOptional() is true for .optional(), .nullish(), and .default() —
      // every form where a payload may legally omit the key, which is the
      // only thing a consumer cares about.
      props[name] = { optional: schema.isOptional() };
    }
    const events: Record<string, EventSnapshot> = {};
    for (const [name, event] of Object.entries(entry.events ?? {})) {
      events[name] = { browserName: event.browserName };
    }
    result[entry.name] = {
      props: sortedKeys(props),
      events: sortedKeys(events),
      slots: [...(entry.slots ?? []).map(({ name }) => name)].sort(),
      parts: [...(entry.parts ?? [])].sort(),
    };
  }
  return { catalogId, entries: sortedKeys(result) };
}

export function readSnapshot(): CatalogSnapshot {
  return JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8')) as CatalogSnapshot;
}
