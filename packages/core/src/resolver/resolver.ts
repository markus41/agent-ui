import { getCatalog, type CatalogEntry } from '../manifest.js';

/**
 * The catalog resolver.
 *
 * A run produces keys, not components: the name of a tool that ran, the kind
 * of artifact it returned, the kind of approval it is asking a person for.
 * Something has to turn those keys into the component that renders them, and
 * the shape everyone reaches for is a renderer registry — a map from key to
 * render function, with a `*` fallback.
 *
 * This is that lookup with the registry's one dangerous affordance removed.
 * Every mapping value is an entry NAME, never a renderer, and every name is
 * looked up in `getCatalog()`. There is no seam that accepts a render
 * function, a component class, or an alternate catalog to resolve against, so
 * a configuration — however hostile, however far downstream, however
 * model-authored — can only ever select among entries the catalog already
 * registered. The catalog stays the single authorization boundary for
 * model-selected UI; this is a convenience over that boundary, never a second
 * one beside it.
 *
 * Protocol-neutral by construction: nothing here knows what produced a key.
 * A tool name is a string. Which wire format delivered it is the business of
 * the adapter packages, and stays there.
 */

/** The three things a run gives you a key for. */
export const RESOLUTION_KINDS = ['toolName', 'artifactKind', 'approvalKind'] as const;

export type ResolutionKind = (typeof RESOLUTION_KINDS)[number];

/**
 * The key a table uses to catch everything it does not name.
 *
 * It is an ordinary key in an ordinary table, which is what keeps it safe: a
 * wildcard match still yields an entry name, and that name is still looked up
 * in the catalog. There is no path where `*` skips the catalog lookup.
 */
export const WILDCARD_KEY = '*';

/**
 * What to do with a key nothing resolves.
 *
 * `'error'` (the default) fails closed — the caller gets a thrown error from
 * `resolve`, or an unresolved outcome from `tryResolve`, and renders nothing.
 * `'text-fallback'` substitutes the catalog's own `HonestState` entry, whose
 * whole purpose is saying the honest thing when there is no reading to
 * report. It is bounded on purpose: a text-shaped surface, not the component
 * that was asked for.
 *
 * These are the two modes the A2UI runtime already settled on for an unknown
 * component name, deliberately reused rather than reinvented, including the
 * default. If the catalog has no `HonestState`, `'text-fallback'` fails
 * closed exactly as `'error'` does — it never invents a surface.
 */
export const UNRESOLVED_MODES = ['error', 'text-fallback'] as const;

export type UnresolvedMode = (typeof UNRESOLVED_MODES)[number];

/** The entry `'text-fallback'` degrades to. Must be registered, or it fails closed. */
export const TEXT_FALLBACK_ENTRY_NAME = 'HonestState';

/** Keys to catalog entry NAMES. Never to renderers — see the file header. */
export type ResolutionTable = Readonly<Record<string, string>>;

export type CatalogResolverOptions = {
  /** Tool name → catalog entry name. May carry `'*'`. */
  readonly byToolName?: ResolutionTable;
  /** Artifact kind → catalog entry name. May carry `'*'`. */
  readonly byArtifactKind?: ResolutionTable;
  /** Approval kind → catalog entry name. May carry `'*'`. */
  readonly byApprovalKind?: ResolutionTable;
  /** Entry name used when a kind's own table — including its `'*'` — says nothing. */
  readonly fallback?: string;
  /** Defaults to `'error'`. See UNRESOLVED_MODES. */
  readonly onUnresolved?: UnresolvedMode;
};

/** Which step of the chain produced the entry. Diagnostics only. */
export type ResolutionSource = 'key' | 'wildcard' | 'fallback' | 'text-fallback';

/**
 * Why nothing resolved. `'not-in-catalog'` is the load-bearing one: the
 * configuration named an entry and the catalog does not register it, which is
 * precisely the case a renderer registry would have rendered anyway.
 */
export type UnresolvedReason = 'no-mapping' | 'not-in-catalog';

export type CatalogResolution =
  | {
      readonly resolved: true;
      readonly entry: CatalogEntry;
      readonly via: ResolutionSource;
    }
  | {
      readonly resolved: false;
      readonly reason: UnresolvedReason;
      /** The entry name the configuration asked for, when it named one. */
      readonly requested: string | null;
    };

export type CatalogResolver = {
  /** The entry, or a thrown error naming the key and what the configuration asked for. */
  readonly resolve: (kind: ResolutionKind, key: string) => CatalogEntry;
  /** The same chain, as a value — for a caller that degrades rather than throws. */
  readonly tryResolve: (kind: ResolutionKind, key: string) => CatalogResolution;
};

const TABLE_FIELDS: Readonly<Record<ResolutionKind, string>> = {
  toolName: 'byToolName',
  artifactKind: 'byArtifactKind',
  approvalKind: 'byApprovalKind',
};

/**
 * A configuration value has to be a name, and this is where that is actually
 * enforced. The type says `string`, but a cast reaches this function with a
 * render function in hand, and accepting it would hand the caller the exact
 * arbitrary-renderer affordance this module exists to withhold. So the check
 * is a runtime one, at the only choke point, in the same shape
 * `manifest.ts` uses for its own definition-time validation.
 */
function assertEntryName(where: string, value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(
      `${where} must be the name of a catalog entry. A resolver selects among entries the ` +
        'catalog already registers; it never takes a renderer.',
    );
  }
  return value;
}

/**
 * Copied into a `Map`, not read from the object.
 *
 * A plain-object lookup walks the prototype chain, so `byToolName['constructor']`
 * on an empty table answers with `Object`'s constructor — a truthy non-string
 * that only the name check above would catch, and only by accident. Copying
 * own enumerable entries into a `Map` removes the chain entirely, which is
 * cheaper to reason about than remembering `Object.hasOwn` at every read.
 */
function copyTable(field: string, table: ResolutionTable | undefined): ReadonlyMap<string, string> {
  const copied = new Map<string, string>();
  if (table === undefined) return copied;
  // Widened deliberately: the type says "object", and the whole reason this
  // check exists is the caller who cast past the type.
  const raw: unknown = table;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error(`${field} must be an object mapping a key to a catalog entry name.`);
  }
  for (const [key, value] of Object.entries(table)) {
    if (!key.trim()) {
      throw new Error(`${field} has a blank key. Name the key it matches, or omit the row.`);
    }
    copied.set(key, assertEntryName(`${field}[${JSON.stringify(key)}]`, value));
  }
  return copied;
}

/**
 * Looked up on every call, deliberately.
 *
 * Components self-register as an import side effect, so the catalog grows as
 * modules load. A resolver built during application start-up and snapshotted
 * then would permanently fail for every component imported after it — and the
 * failure would look like a missing entry rather than a stale cache. A linear
 * scan of ~80 entries per resolution is the price of never being able to
 * answer from a catalog that no longer exists.
 */
function findEntry(name: string): CatalogEntry | undefined {
  return getCatalog().find((entry) => entry.name === name);
}

export function createCatalogResolver(options: CatalogResolverOptions = {}): CatalogResolver {
  const rawOptions: unknown = options;
  if (typeof rawOptions !== 'object' || rawOptions === null || Array.isArray(rawOptions)) {
    throw new Error('createCatalogResolver takes an options object.');
  }

  const tables: Readonly<Record<ResolutionKind, ReadonlyMap<string, string>>> = {
    toolName: copyTable(TABLE_FIELDS.toolName, options.byToolName),
    artifactKind: copyTable(TABLE_FIELDS.artifactKind, options.byArtifactKind),
    approvalKind: copyTable(TABLE_FIELDS.approvalKind, options.byApprovalKind),
  };

  const fallback =
    options.fallback === undefined ? undefined : assertEntryName('fallback', options.fallback);

  const onUnresolved: UnresolvedMode = options.onUnresolved ?? 'error';
  if (!UNRESOLVED_MODES.includes(onUnresolved)) {
    throw new Error(`onUnresolved must be one of ${UNRESOLVED_MODES.join(', ')}.`);
  }

  /**
   * The one place a resolution can end without the catalog having answered.
   * Both branches still go through `findEntry`, so `'text-fallback'` is a
   * substitution *within* the catalog, not an escape from it.
   */
  const degrade = (reason: UnresolvedReason, requested: string | null): CatalogResolution => {
    if (onUnresolved === 'text-fallback') {
      const entry = findEntry(TEXT_FALLBACK_ENTRY_NAME);
      if (entry) return { resolved: true, entry, via: 'text-fallback' };
    }
    return { resolved: false, reason, requested };
  };

  const tryResolve = (kind: ResolutionKind, key: string): CatalogResolution => {
    if (!RESOLUTION_KINDS.includes(kind)) {
      // Silently falling back on an unrecognised kind would hide the caller's
      // bug behind a plausible-looking component.
      throw new Error(`Unknown resolution kind "${kind}". Use one of ${RESOLUTION_KINDS.join(', ')}.`);
    }
    if (typeof key !== 'string') {
      throw new Error(`A ${kind} key must be a string.`);
    }

    const table = tables[kind];
    let via: ResolutionSource = 'key';
    let name = table.get(key);
    if (name === undefined) {
      via = 'wildcard';
      name = table.get(WILDCARD_KEY);
    }
    if (name === undefined) {
      via = 'fallback';
      name = fallback;
    }
    if (name === undefined) return degrade('no-mapping', null);

    const entry = findEntry(name);
    return entry ? { resolved: true, entry, via } : degrade('not-in-catalog', name);
  };

  const resolve = (kind: ResolutionKind, key: string): CatalogEntry => {
    const outcome = tryResolve(kind, key);
    if (outcome.resolved) return outcome.entry;
    throw new Error(
      outcome.reason === 'not-in-catalog'
        ? `The resolver maps ${kind} "${key}" to "${outcome.requested}", which the catalog does ` +
          'not register. Register that component, or map the key to an entry that exists — the ' +
          'catalog is the only place a component can come from.'
        : `Nothing resolves ${kind} "${key}". Add a row for it, a "${WILDCARD_KEY}" row, or a ` +
          'fallback entry name.',
    );
  };

  return { resolve, tryResolve };
}
