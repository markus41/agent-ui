import { describe, it, expect, beforeEach } from 'vitest';
import { z } from 'zod';
import { defineComponent, registerComponent, resetCatalog } from '../manifest.js';
import {
  createCatalogResolver,
  RESOLUTION_KINDS,
  TEXT_FALLBACK_ENTRY_NAME,
  WILDCARD_KEY,
  type CatalogResolverOptions,
  type ResolutionKind,
} from './resolver.js';

const states = {
  loading: { title: 'Loading the reading' },
  streaming: { title: 'Receiving the reading' },
  empty: { title: 'No reading yet', action: 'Take a reading' },
  error: { title: 'Could not take the reading', action: 'Retry' },
  offline: { title: 'Disconnected', action: 'Reconnect' },
  ready: { title: 'The reading' },
};

function register(name: string, tagName: `aui-${string}`): void {
  registerComponent(
    defineComponent({
      name,
      tagName,
      description: `Renders a probe reading for ${name}. Use inside a Row or Column.`,
      props: z.object({ label: z.string().describe('The visible label for the value.') }),
      elementProperties: [{ name: 'label', kind: 'string' }],
      events: {},
      acceptsChildren: false,
      parts: [],
      personalization: null,
      states,
      render: () => name,
    }),
  );
}

/** The name no configuration in this file ever gets to resolve to. */
const UNREGISTERED = 'NotInTheCatalog';

/** All the security assertion needs from anything calling itself a resolver. */
type Yielder = { resolve: (kind: ResolutionKind, key: string) => { name: string } };

/**
 * Every configuration shape that can name an entry, for each kind: the exact
 * key, the kind's own wildcard row, and the global fallback. The security
 * claim is about all of them at once — a resolver that fails closed on an
 * exact key but honours an unregistered wildcard would be no boundary at all.
 */
type Placement = 'exact key' | 'wildcard' | 'global fallback';

function optionsFor(kind: ResolutionKind, placement: Placement, name: string): CatalogResolverOptions {
  if (placement === 'global fallback') return { fallback: name };
  const table = placement === 'exact key' ? { probe: name } : { [WILDCARD_KEY]: name };
  const byKind: Record<ResolutionKind, CatalogResolverOptions> = {
    toolName: { byToolName: table },
    artifactKind: { byArtifactKind: table },
    approvalKind: { byApprovalKind: table },
  };
  return byKind[kind];
}

function everyConfigurationNaming(
  name: string,
): { label: string; kind: ResolutionKind; key: string; options: CatalogResolverOptions }[] {
  const placements: Placement[] = ['exact key', 'wildcard', 'global fallback'];
  return RESOLUTION_KINDS.flatMap((kind) =>
    placements.map((placement) => ({
      label: `${kind} ${placement}`,
      kind,
      key: 'probe',
      options: optionsFor(kind, placement, name),
    })),
  );
}

describe('catalog resolver', () => {
  beforeEach(() => resetCatalog());

  it('resolves an exact key to the registered entry', () => {
    register('ProbeCard', 'aui-probe-card');
    const resolver = createCatalogResolver({ byToolName: { search: 'ProbeCard' } });
    expect(resolver.resolve('toolName', 'search').name).toBe('ProbeCard');
    expect(resolver.tryResolve('toolName', 'search')).toMatchObject({ resolved: true, via: 'key' });
  });

  it('falls through exact key, then the kind wildcard, then the global fallback', () => {
    register('ProbeCard', 'aui-probe-card');
    register('ProbeWildcard', 'aui-probe-wildcard');
    register('ProbeFallback', 'aui-probe-fallback');
    const resolver = createCatalogResolver({
      byToolName: { search: 'ProbeCard', [WILDCARD_KEY]: 'ProbeWildcard' },
      byArtifactKind: {},
      fallback: 'ProbeFallback',
    });
    expect(resolver.resolve('toolName', 'search').name).toBe('ProbeCard');
    expect(resolver.resolve('toolName', 'anything-else').name).toBe('ProbeWildcard');
    // The artifact table is empty and has no wildcard, so it reaches the global one.
    expect(resolver.resolve('artifactKind', 'diff').name).toBe('ProbeFallback');
  });

  it('fails closed when nothing maps the key', () => {
    register('ProbeCard', 'aui-probe-card');
    const resolver = createCatalogResolver({ byToolName: { search: 'ProbeCard' } });
    expect(resolver.tryResolve('toolName', 'other')).toMatchObject({
      resolved: false,
      reason: 'no-mapping',
    });
    expect(() => resolver.resolve('toolName', 'other')).toThrow(/Nothing resolves toolName "other"/);
  });

  // The whole security value of this module. An entry the catalog does not
  // register must be unreachable through EVERY configuration, in EVERY mode —
  // the catalog stays the only authorization boundary for model-selected UI.
  describe('an unregistered name is unresolvable', () => {
    /**
     * The claim, as one reusable assertion: across every configuration that
     * can name an entry, a resolver either fails closed or yields something
     * that is not the unregistered name.
     */
    function assertNeverYieldsUnregistered(build: (options: CatalogResolverOptions) => Yielder): void {
      for (const { label, kind, key, options } of everyConfigurationNaming(UNREGISTERED)) {
        const resolver = build(options);
        let yielded: string | null = null;
        try {
          yielded = resolver.resolve(kind, key).name;
        } catch {
          // Failing closed satisfies the claim.
        }
        expect(yielded, `${label} yielded the unregistered entry`).not.toBe(UNREGISTERED);
      }
    }

    /**
     * Proven red first (lane plan §6). `trustingResolver` is the shape this
     * module refuses to be: a renderer registry that answers from its own
     * configuration without asking the catalog. The assertion above has to
     * FAIL against it, or it never could have failed against anything — and
     * this is the one guard in the lane whose failure mode is silent.
     */
    const trustingResolver = (options: CatalogResolverOptions): Yielder => ({
      resolve: (kind, key) => {
        const table =
          kind === 'toolName'
            ? options.byToolName
            : kind === 'artifactKind'
              ? options.byArtifactKind
              : options.byApprovalKind;
        const name = table?.[key] ?? table?.[WILDCARD_KEY] ?? options.fallback;
        if (name === undefined) throw new Error(`nothing maps ${kind} "${key}"`);
        return { name };
      },
    });

    it('is an assertion that can fail: a resolver trusting its configuration does not pass it', () => {
      register('ProbeCard', 'aui-probe-card');
      expect(() => assertNeverYieldsUnregistered(trustingResolver)).toThrow(
        /yielded the unregistered entry/,
      );
    });

    it('holds for the real resolver, across every configuration that can name an entry', () => {
      register('ProbeCard', 'aui-probe-card');
      assertNeverYieldsUnregistered(createCatalogResolver);
    });

    it.each(everyConfigurationNaming(UNREGISTERED))(
      'fails closed via $label under the default mode',
      ({ kind, key, options }) => {
        register('ProbeCard', 'aui-probe-card');
        const resolver = createCatalogResolver(options);
        expect(resolver.tryResolve(kind, key)).toMatchObject({
          resolved: false,
          reason: 'not-in-catalog',
          requested: UNREGISTERED,
        });
        expect(() => resolver.resolve(kind, key)).toThrow(/does not register/);
      },
    );

    it.each(everyConfigurationNaming(UNREGISTERED))(
      'never yields the unregistered entry via $label under text-fallback',
      ({ kind, key, options }) => {
        register('ProbeCard', 'aui-probe-card');
        register(TEXT_FALLBACK_ENTRY_NAME, 'aui-honest-state');
        const resolver = createCatalogResolver({ ...options, onUnresolved: 'text-fallback' });
        const entry = resolver.resolve(kind, key);
        expect(entry.name).not.toBe(UNREGISTERED);
        expect(entry.name).toBe(TEXT_FALLBACK_ENTRY_NAME);
        expect(resolver.tryResolve(kind, key)).toMatchObject({ via: 'text-fallback' });
      },
    );

    it('fails closed under text-fallback when the fallback entry is itself unregistered', () => {
      register('ProbeCard', 'aui-probe-card');
      const resolver = createCatalogResolver({
        byToolName: { [WILDCARD_KEY]: UNREGISTERED },
        onUnresolved: 'text-fallback',
      });
      expect(resolver.tryResolve('toolName', 'search')).toMatchObject({ resolved: false });
      expect(() => resolver.resolve('toolName', 'search')).toThrow(/does not register/);
    });

    it('cannot be reached through the prototype chain of a table', () => {
      register('ProbeCard', 'aui-probe-card');
      const resolver = createCatalogResolver({ byToolName: { search: 'ProbeCard' } });
      for (const inherited of ['constructor', 'toString', 'valueOf', 'hasOwnProperty']) {
        expect(() => resolver.resolve('toolName', inherited)).toThrow(/Nothing resolves/);
      }
    });
  });

  it('refuses a configuration value that is not an entry name', () => {
    const renderer = () => 'arbitrary';
    expect(() =>
      // A cast is the only way to get here, and it is exactly the call this
      // module exists to refuse: a registry that accepts a renderer is a
      // second authorization boundary.
      createCatalogResolver({ byToolName: { search: renderer } } as unknown as CatalogResolverOptions),
    ).toThrow(/must be the name of a catalog entry/);
    expect(() => createCatalogResolver({ fallback: '' })).toThrow(
      /must be the name of a catalog entry/,
    );
  });

  it('reads the catalog at resolve time, not at construction time', () => {
    // Components self-register as an import side effect, so a resolver built
    // before a component's module loaded must still resolve it afterwards.
    const resolver = createCatalogResolver({ byToolName: { search: 'ProbeCard' } });
    expect(resolver.tryResolve('toolName', 'search')).toMatchObject({ resolved: false });
    register('ProbeCard', 'aui-probe-card');
    expect(resolver.resolve('toolName', 'search').name).toBe('ProbeCard');
  });

  it('rejects an unknown resolution kind rather than falling back', () => {
    register('ProbeCard', 'aui-probe-card');
    const resolver = createCatalogResolver({ fallback: 'ProbeCard' });
    expect(() => resolver.resolve('artefactKind' as unknown as ResolutionKind, 'diff')).toThrow(
      /Unknown resolution kind/,
    );
  });

  it('rejects an invalid unresolved mode', () => {
    expect(() =>
      createCatalogResolver({ onUnresolved: 'render-anyway' } as unknown as CatalogResolverOptions),
    ).toThrow(/onUnresolved must be one of/);
  });
});
