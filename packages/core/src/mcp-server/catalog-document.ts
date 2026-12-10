/**
 * The shape of `dist/catalog.json`, as the server reads it.
 *
 * Declared here rather than imported from `../manifest.js`: the manifest's
 * `CatalogEntry` is the AUTHORING type — Zod schemas, a `render` function, live
 * component classes — and loading it would pull Lit and the whole component
 * kernel into a process that has no DOM. `catalog.json` is the published,
 * protocol-neutral projection of that manifest, and this file is a type over
 * the projection, nothing more. It is deliberately permissive about strings the
 * projection may grow (`status`) so a newer catalog read by an older server
 * degrades to an unfamiliar status, never to a crash.
 */

export interface CatalogPropertyRecord {
  readonly name: string;
  readonly source: string;
  readonly kind: 'string' | 'number' | 'boolean' | 'string-or-number' | 'json';
  readonly type: string;
  readonly required: boolean;
  readonly description?: string;
  readonly choices?: readonly string[];
  readonly attribute?: string;
  readonly reflects?: boolean;
}

export interface CatalogEventRecord {
  readonly name: string;
  readonly browserName: string;
  readonly description: string;
  readonly detail: readonly CatalogPropertyRecord[];
}

export interface CatalogStateCopyRecord {
  readonly title: string;
  readonly detail?: string;
  readonly action?: string;
}

export interface CatalogPreviewRecord {
  readonly props: Readonly<Record<string, unknown>>;
}

export interface CatalogDeprecationRecord {
  readonly replacedBy: string;
  readonly since: string;
  readonly removeAfter: string;
}

export interface CatalogComponentRecord {
  readonly name: string;
  readonly tagName: string;
  readonly modulePath: string;
  readonly acceptsChildren: boolean;
  readonly slots?: readonly { readonly name: string; readonly description: string }[];
  readonly description: string;
  readonly status: string;
  readonly a2uiEligibility?: string;
  readonly whenToUse?: string;
  readonly doNotUse?: string;
  readonly alternatives?: readonly string[];
  readonly states: Readonly<Record<string, CatalogStateCopyRecord>>;
  readonly parts: readonly string[];
  readonly properties: readonly CatalogPropertyRecord[];
  readonly events: readonly CatalogEventRecord[];
  readonly preview?: CatalogPreviewRecord;
  readonly presentation?: readonly {
    readonly name: string;
    readonly description?: string;
    readonly values: readonly (string | boolean)[];
  }[];
  readonly presentations?: readonly {
    readonly name: string;
    readonly label: string;
    readonly description: string;
    readonly props: CatalogPreviewRecord['props'];
  }[];
  readonly deprecated?: CatalogDeprecationRecord;
}

export interface CatalogDocument {
  readonly schemaVersion: number;
  readonly packageVersion: string;
  readonly catalogId: string;
  readonly components: readonly CatalogComponentRecord[];
}

export const WIDGET_URI_PREFIX = 'ui://aui/';

export function catalogComponentDirectory(component: Pick<CatalogComponentRecord, 'modulePath'>) {
  return /^dist\/components\/([a-z0-9-]+)\//.exec(component.modulePath)?.[1];
}

/** One `--aui-*` custom property, as the token contract publishes it. */
export interface TokenRecord {
  readonly name: string;
  readonly note: string;
  readonly default?: string;
}

/**
 * The import specifier a controlled consumer uses for one entry, derived from
 * the entry's own `modulePath` and never from its tag: the two disagree for at
 * least one entry — `diff-view/` registers `aui-diff` — so a specifier
 * guessed from the tag would not resolve.
 */
export function importSpecifier(component: CatalogComponentRecord): string {
  const directory = component.modulePath.split('/').at(-2);
  return `@ahling_dev/agent-ui-core/components/${directory ?? component.tagName.replace(/^aui-/, '')}`;
}

/** The first sentence of an entry's description — its one-line summary. */
export function summarize(description: string): string {
  const stop = description.search(/\.(\s|$)/);
  return stop === -1 ? description.trim() : description.slice(0, stop + 1).trim();
}
