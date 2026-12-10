import type {
  CatalogEntry,
  CatalogEvents,
  CatalogPersonalizationSchema,
  CatalogPropsSchema,
  RenderFn,
} from '@ahling_dev/agent-ui-core';

export type A2UIRenderContext = {
  readonly surfaceId: string;
  readonly componentId: string;
  readonly basePath: string;
  readonly theme?: unknown;
  /**
   * Person-owned values resolved by the host. They are kept outside the
   * model-authored props boundary and applied last by the catalog adapter.
   */
  readonly personalization?: Readonly<Record<string, unknown>>;
  readonly accessibility: Readonly<Record<string, unknown>>;
  /** Host-safe attributes derived from resolved accessibility metadata. */
  readonly attributes: Readonly<Record<string, string>>;
  /** Host-owned announcement policy; payload props cannot change it. */
  readonly liveRegionMode: 'standalone' | 'delegated';
};

type LitTemplateResult = {
  readonly ['_$litType$']: 1;
  readonly strings: TemplateStringsArray;
  readonly values: readonly unknown[];
};

const nothing = Symbol.for('lit-nothing');

function captureTemplate(strings: TemplateStringsArray, ..._values: readonly unknown[]): TemplateStringsArray {
  return strings;
}

const hostWrapperTemplate = captureTemplate`<div
  data-a2ui-root
  data-a2ui-surface=${0}
  data-a2ui-component=${0}
  data-a2ui-base-path=${0}
  data-a2ui-theme=${0}
  aria-label=${0}
  aria-description=${0}
  aria-hidden=${0}
  aria-live=${0}
  data-aui-live-region-owner=${0}
>${0}</div>`;

function hostValue(value: unknown): unknown {
  return value === undefined ? nothing : value;
}

function wrapForHost(output: unknown, context: A2UIRenderContext | undefined): unknown {
  if (context === undefined) return output;
  return {
    '_$litType$': 1,
    strings: hostWrapperTemplate,
    values: [
      context.surfaceId,
      context.componentId,
      context.basePath,
      hostValue(context.theme === undefined ? undefined : JSON.stringify(context.theme)),
      hostValue(context.attributes['aria-label']),
      hostValue(context.attributes['aria-description']),
      hostValue(context.attributes['aria-hidden']),
      hostValue(context.attributes['aria-live']),
      context.liveRegionMode === 'delegated' ? 'host' : nothing,
      output,
    ],
  } satisfies LitTemplateResult;
}

/**
 * Adapts our catalog entries into the shape `createA2UICatalog` expects, without
 * importing an A2UI SDK — that dependency belongs to the consumer, which is what
 * keeps P2 intact and lets this library survive A2UI's pre-1.0 churn.
 *
 * A2UI's contract: an entry is a name, a Zod props schema, a description, and a
 * render function. Children arrive as a `children(id)` callback rather than as a
 * prop, and are referenced by ID — they are never inlined.
 *
 * Lives in its own package, not in `core/components/surface-shell/`, because it
 * is a CATALOG-wide consumer rather than a protocol endpoint. `surface-shell/`
 * is reserved by P1 for code that speaks a wire protocol to a host — that is
 * `host-protocol.ts` and `host-bridge.ts`. This file speaks to no host; it maps
 * every registered entry into a shape. `core/src/index.ts` anticipated exactly
 * this split and deliberately refused to re-export components so that a
 * catalog-wide consumer could be a separate package rather than a subpath.
 */

export type A2UIRenderArgs<
  TProps extends CatalogPropsSchema = CatalogPropsSchema,
  TEvents extends CatalogEvents = CatalogEvents,
  TPersonalization extends CatalogPersonalizationSchema = null,
> = Parameters<RenderFn<TProps, TEvents, TPersonalization>>[0] & {
  readonly context?: A2UIRenderContext;
};

export type A2UIComponentDefinition<
  TProps extends CatalogPropsSchema = CatalogPropsSchema,
  TEvents extends CatalogEvents = CatalogEvents,
  TPersonalization extends CatalogPersonalizationSchema = null,
> = {
  readonly props: TProps;
  /** Whether the authoritative manifest permits declarative child projection. */
  readonly acceptsChildren: boolean;
  /** Schema for host-owned preferences; null/undefined opts out. */
  readonly personalization?: CatalogEntry['personalization'];
  readonly description: string;
  readonly render: (args: A2UIRenderArgs<TProps, TEvents, TPersonalization>) => unknown;
};

export function toA2UICatalogDefinition<
  TProps extends CatalogPropsSchema,
  TEvents extends CatalogEvents,
  TName extends string,
  TPersonalization extends CatalogPersonalizationSchema,
>(entry: CatalogEntry<TProps, TEvents, TName, TPersonalization>): A2UIComponentDefinition<
  TProps,
  TEvents,
  TPersonalization
> {
  return {
    props: entry.props,
    acceptsChildren: entry.acceptsChildren,
    // Present only when the entry actually opts in: null means "no host
    // preferences", and emitting the key for every entry would put an
    // always-undefined field on the definition shape the landed type test
    // pins for personalization-free entries.
    ...(entry.personalization == null ? {} : { personalization: entry.personalization }),
    description: entry.description,
    render: (args) => {
      const props = {
        ...args.props,
        ...(args.context?.personalization ?? {}),
      };
      return wrapForHost(
        entry.render({
          props,
          children: args.children,
          ...(args.dispatch === undefined ? {} : { dispatch: args.dispatch }),
        }),
        args.context,
      );
    },
  };
}

type EntryProps<TEntry> =
  TEntry extends CatalogEntry<infer TProps, any, any> ? TProps : never;

type EntryEvents<TEntry> =
  TEntry extends CatalogEntry<any, infer TEvents, any> ? TEvents : never;

type EntryPersonalization<TEntry> =
  TEntry extends CatalogEntry<any, any, any, infer TPersonalization>
    ? TPersonalization
    : never;

export type A2UICatalog<
  TEntries extends readonly CatalogEntry<any, any, any, any>[],
> = Record<string, A2UIComponentDefinition> & {
  [TEntry in TEntries[number] as TEntry['name']]: A2UIComponentDefinition<
    EntryProps<TEntry>,
    EntryEvents<TEntry>,
    EntryPersonalization<TEntry>
  >;
};

export function toA2UICatalog<
  const TEntries extends readonly CatalogEntry<any, any, any, any>[],
>(entries: TEntries): A2UICatalog<TEntries> {
  const catalog: Record<string, A2UIComponentDefinition> = {};
  for (const entry of entries) catalog[entry.name] = toA2UICatalogDefinition(entry);
  return catalog as unknown as A2UICatalog<TEntries>;
}

/**
 * True only for an entry explicitly marked `a2uiEligibility: 'a2ui-eligible'`.
 * An entry that says nothing reads as `'controlled-only'`, `@ahling_dev/agent-ui-core`'s
 * `DEFAULT_A2UI_ELIGIBILITY` — which reads as false here, not as "not yet
 * decided."
 *
 * The default is the literal string below, not the imported constant, and
 * that is deliberate rather than an oversight: `packages/core/dist/browser/agent-ui-elements.js`
 * re-exports exactly `CATALOG_ID` and `getCatalog` from core (see
 * `scripts/build-packages.mts`'s hand-maintained list), and this package's own
 * Blazor runtime bundle externalizes every `@ahling_dev/agent-ui-core` import to
 * that same file. A value import of `DEFAULT_A2UI_ELIGIBILITY` would resolve
 * fine for every OTHER consumer of this package and then fail exactly one
 * build — `pnpm verify:nuget` — with "does not provide an export named
 * DEFAULT_A2UI_ELIGIBILITY," since core's curated Blazor re-export list was
 * never meant to grow with every new manifest constant. `catalog.test.ts`
 * pins the two literals equal, so a change to core's default fails loudly
 * here instead of drifting silently.
 *
 * `toA2UICatalog()` above does not call this. It never has: `getCatalog()`
 * passed through it wholesale is the pattern this package's own README, its
 * quick-start doc, and a majority of its integration tests are written
 * against, and every one of those already predates this field. Filtering
 * inside `toA2UICatalog()` would silently empty all of them the moment an
 * entry lacked the field — which, on the day this shipped, was every entry.
 * This function is how a HOST builds a model-selectable subset on purpose:
 * `toA2UICatalog(getCatalog().filter(isA2UIEligible))`.
 */
export function isA2UIEligible(entry: CatalogEntry<any, any, any, any>): boolean {
  return (entry.a2uiEligibility ?? 'controlled-only') === 'a2ui-eligible';
}

/**
 * `getCatalog().filter(isA2UIEligible)` as a named step, so a host's own
 * wiring reads as "the model-safe catalog" rather than an unexplained
 * `.filter(...)` a future edit might drop without noticing what it did.
 */
export function filterA2UIEligible<
  const TEntries extends readonly CatalogEntry<any, any, any, any>[],
>(entries: TEntries): readonly TEntries[number][] {
  return entries.filter(isA2UIEligible);
}
