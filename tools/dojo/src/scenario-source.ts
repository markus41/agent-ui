/**
 * The ONE place the scenario index's location and field names appear.
 *
 * The dojo CONSUMES the scenario corpus; it does not define it. The corpus and
 * its index are owned by the lane that owns `fixtures/**` and
 * `tools/protocol-acceptance/**` (#33), and as of `ad999e2` neither exists on
 * this branch — the wave-1 corpus was reverted out of tracking and handed to
 * that lane. Its final path is therefore still that lane's call.
 *
 * Everything that would have to change when it lands is in this file: the
 * candidate repo paths, the published filename, the field names, the category
 * vocabulary, and the normalisation. Re-pointing the dojo is a one-file edit,
 * by construction rather than by convention.
 *
 * ### Why this file imports nothing
 *
 * `tools/dojo/build.mts` loads it directly (`await import('./src/scenario-source.ts')`,
 * which Node 24 type-strips) so the build and the browser bundle read the SAME
 * constants rather than two copies that drift. That only works while every
 * statement here is erasable TypeScript with no runtime import, so keep it that
 * way: a single `import { x } from '@ahling_dev/...'` here would drag Lit and the
 * DOM into a build script.
 *
 * ### Absence is a state, not a failure
 *
 * A missing index makes the dojo render its `empty` state naming what is
 * missing and what to do about it (`states.ts` → `SCENARIOS.empty`), never a
 * blank tab and never a failed build. "No scenarios published yet" is a real
 * condition this surface has to survive, so it is a requirement satisfied here
 * rather than a gap worked around.
 */

/**
 * Where the index may live, in preference order.
 *
 * Both entries are repo-relative. The first is where the owning lane's brief
 * says it will most likely land; the second is where the reverted wave-1 work
 * had put it. The build takes the first one that exists and publishes it under
 * `SCENARIO_INDEX_PUBLISHED_FILE`; the browser never sees a repo path.
 */
export const SCENARIO_INDEX_REPO_PATHS: readonly string[] = [
  'tools/protocol-acceptance/scenarios.json',
  'fixtures/scenarios.json',
];

/** The name the build publishes the index under, inside the dojo's own output. */
export const SCENARIO_INDEX_PUBLISHED_FILE = 'scenario-index.json';

/** Where a published fixture file lands, relative to the dojo's own output. */
export const SCENARIO_FILE_DIRECTORY = 'scenarios';

/**
 * Repo roots a scenario file may be published from.
 *
 * A `files` entry naming anything else is REFUSED rather than copied: an index
 * is data owned by another lane, and a build step that copies whatever path
 * that data names is a build step that will one day copy `.env`.
 */
export const SCENARIO_FILE_ROOTS: readonly string[] = ['fixtures/', 'tools/protocol-acceptance/'];

/** The three delivery modes a scenario can belong to. */
export const SCENARIO_CATEGORIES = ['ag-ui', 'a2ui', 'mcp-apps'] as const;
export type ScenarioCategory = (typeof SCENARIO_CATEGORIES)[number];

/**
 * The agreed entry shape, spelled out so a rename is a diff here and nowhere
 * else. Keys are this module's own vocabulary; values are the wire names.
 */
export const SCENARIO_FIELDS = {
  id: 'id',
  files: 'files',
  expectedTerminalState: 'expectedTerminalState',
  label: 'label',
  description: 'description',
  category: 'category',
  expectsFailure: 'expectsFailure',
} as const;

/**
 * Wire names this module will read when the agreed name is absent.
 *
 * These are the names the reverted wave-1 index actually used. Accepting them
 * keeps the dojo working across the handover; REPORTING them (every read that
 * uses one lands in `ScenarioIndex.compatibilityAliases`) is what stops the
 * compatibility layer from becoming permanent by silence.
 */
export const SCENARIO_FIELD_ALIASES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  expectedTerminalState: ['terminalState'],
  label: ['planScenario', 'name'],
  category: ['protocol'],
});

/** The list key at the top of the index document. */
export const SCENARIO_LIST_KEY = 'scenarios';

/** The per-protocol wrapper the reverted index used to hang shared metadata off. */
export const SCENARIO_PROTOCOL_WRAPPER_KEY = 'protocols';

/** One scenario, normalised. */
export type DojoScenario = {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly category: ScenarioCategory;
  readonly files: readonly string[];
  readonly expectedTerminalState: unknown;
  readonly expectsFailure: boolean;
};

/**
 * What reading the index produced.
 *
 * Three outcomes, because three is what the surface can render honestly:
 * the index is there and readable, it is not there at all, or it is there and
 * is not what this page can read. The third carries the reason verbatim — a
 * page that says "error" without saying which field was wrong is the vague
 * copy `packages/core/src/states.ts:39` exists to forbid.
 */
export type ScenarioIndex =
  | {
      readonly kind: 'published';
      readonly scenarios: readonly DojoScenario[];
      readonly compatibilityAliases: readonly string[];
      readonly skipped: readonly string[];
    }
  | { readonly kind: 'absent'; readonly triedPaths: readonly string[] }
  | { readonly kind: 'malformed'; readonly problems: readonly string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads one field by its agreed name, then by each recognised alias. Returns
 * the value and the alias that produced it, so the caller can report the alias
 * rather than absorb it.
 */
function field(
  entry: Record<string, unknown>,
  key: keyof typeof SCENARIO_FIELDS,
): { readonly value: unknown; readonly via?: string } {
  const canonical = SCENARIO_FIELDS[key];
  if (Object.hasOwn(entry, canonical)) return { value: entry[canonical] };
  for (const alias of SCENARIO_FIELD_ALIASES[key] ?? []) {
    if (Object.hasOwn(entry, alias)) return { value: entry[alias], via: `${canonical} <- ${alias}` };
  }
  return { value: undefined };
}

function asCategory(value: unknown): ScenarioCategory | undefined {
  return typeof value === 'string' && (SCENARIO_CATEGORIES as readonly string[]).includes(value)
    ? (value as ScenarioCategory)
    : undefined;
}

/** A `files` value, defensively: only strings inside the permitted roots survive. */
export function acceptableScenarioFiles(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.replaceAll('\\', '/').replace(/^\.\//, ''))
    .filter((entry) => !entry.includes('..'))
    .filter((entry) => SCENARIO_FILE_ROOTS.some((root) => entry.startsWith(root)));
}

/** The URL, relative to the dojo's own output, that a repo-relative file is published at. */
export function publishedScenarioFile(repoRelativePath: string): string {
  return `${SCENARIO_FILE_DIRECTORY}/${repoRelativePath.replaceAll('\\', '/')}`;
}

/**
 * Normalises one index document into this module's own vocabulary.
 *
 * Total: it never throws on hostile input, and it never invents a scenario. An
 * entry it cannot read is named in `skipped` rather than dropped silently, so
 * a partial index is visibly partial.
 */
export function readScenarioIndex(raw: unknown): ScenarioIndex {
  const problems: string[] = [];
  const list = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw[SCENARIO_LIST_KEY])
      ? (raw[SCENARIO_LIST_KEY] as unknown[])
      : undefined;
  if (list === undefined) {
    problems.push(
      `the index has no "${SCENARIO_LIST_KEY}" array at its top level, and is not an array itself`,
    );
    return { kind: 'malformed', problems };
  }

  const aliases = new Set<string>();
  const skipped: string[] = [];
  const scenarios: DojoScenario[] = [];
  for (const [index, entry] of list.entries()) {
    if (!isRecord(entry)) {
      skipped.push(`entry ${index} is not an object`);
      continue;
    }
    const id = entry[SCENARIO_FIELDS.id];
    if (typeof id !== 'string' || id.trim() === '') {
      skipped.push(`entry ${index} has no "${SCENARIO_FIELDS.id}"`);
      continue;
    }
    const categoryRead = field(entry, 'category');
    const category = asCategory(categoryRead.value);
    if (category === undefined) {
      skipped.push(
        `${id}: "${SCENARIO_FIELDS.category}" is not one of ${SCENARIO_CATEGORIES.join(', ')}`,
      );
      continue;
    }
    if (categoryRead.via !== undefined) aliases.add(categoryRead.via);

    const labelRead = field(entry, 'label');
    if (labelRead.via !== undefined) aliases.add(labelRead.via);
    const terminalRead = field(entry, 'expectedTerminalState');
    if (terminalRead.via !== undefined) aliases.add(terminalRead.via);

    const description = entry[SCENARIO_FIELDS.description];
    const expectsFailure = entry[SCENARIO_FIELDS.expectsFailure];
    scenarios.push({
      id,
      label: typeof labelRead.value === 'string' && labelRead.value !== '' ? labelRead.value : id,
      description: typeof description === 'string' ? description : '',
      category,
      files: acceptableScenarioFiles(field(entry, 'files').value),
      expectedTerminalState: terminalRead.value,
      expectsFailure: expectsFailure === true,
    });
  }

  if (scenarios.length === 0) {
    problems.push(`no readable scenario in an index of ${list.length}`, ...skipped);
    return { kind: 'malformed', problems };
  }
  return { kind: 'published', scenarios, compatibilityAliases: [...aliases].sort(), skipped };
}

/** The minimal `fetch` this module needs, so a test can pass a function instead of a server. */
export type ScenarioFetch = (url: string) => Promise<{ readonly ok: boolean; readonly status: number; json(): Promise<unknown> }>;

/**
 * Fetches the published index.
 *
 * A 404 is `absent`, not an error: the build publishes nothing when the corpus
 * has not landed, and that is the ordinary state of this branch today. Anything
 * else that goes wrong is `malformed` and carries its own reason.
 */
export async function fetchScenarioIndex(fetchImpl: ScenarioFetch): Promise<ScenarioIndex> {
  let response: Awaited<ReturnType<ScenarioFetch>>;
  try {
    response = await fetchImpl(SCENARIO_INDEX_PUBLISHED_FILE);
  } catch (error) {
    return {
      kind: 'malformed',
      problems: [`the index could not be requested: ${String(error)}`],
    };
  }
  if (response.status === 404) return { kind: 'absent', triedPaths: SCENARIO_INDEX_REPO_PATHS };
  if (!response.ok) {
    return { kind: 'malformed', problems: [`the index responded ${response.status}`] };
  }
  try {
    return readScenarioIndex(await response.json());
  } catch (error) {
    return { kind: 'malformed', problems: [`the index is not valid JSON: ${String(error)}`] };
  }
}
