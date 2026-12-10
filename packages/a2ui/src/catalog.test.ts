/**
 * Runs under node, not the repo-wide happy-dom.
 *
 * The last test below resolves `new URL('./catalog.ts', import.meta.url)` and
 * reads the result with `fs.readFileSync`. Under happy-dom, `import.meta.url`
 * resolves relative URLs against a fake `http://localhost:3000` base instead
 * of the real `file://` location, so the same construction yields a `http:`
 * URL and `readFileSync` throws "URL must be of scheme file" — regardless of
 * what `catalog.ts` actually contains. That failure is an artifact of the DOM
 * shim, not a signal about the P2 guard it's meant to enforce. Removing this
 * pragma breaks that guard on this suite.
 */
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { DEFAULT_A2UI_ELIGIBILITY, type CatalogEntry } from '@ahling_dev/agent-ui-core';
import { filterA2UIEligible, isA2UIEligible, toA2UICatalog, toA2UICatalogDefinition } from './catalog.js';

function entry(name: string): CatalogEntry {
  return {
    name,
    tagName: `aui-${name.toLowerCase()}`,
    description: `Use ${name} inside a Surface.`,
    props: z.object({ label: z.string().describe('What it says.') }),
    elementProperties: [{ name: 'label', kind: 'string' }],
    events: {},
    acceptsChildren: false,
    parts: [],
    personalization: null,
    states: {
      loading: { title: 'Loading' },
      streaming: { title: 'Receiving' },
      empty: { title: 'Nothing here', action: 'Add one' },
      error: { title: 'Could not load it', action: 'Retry' },
      offline: { title: 'Disconnected', action: 'Reconnect' },
      ready: { title: 'Ready' },
    },
    render: () => null,
  };
}

function context(personalization: Readonly<Record<string, unknown>>) {
  return {
    surfaceId: 'surface',
    componentId: 'root',
    basePath: '/',
    personalization,
    accessibility: {},
    attributes: {},
    liveRegionMode: 'standalone' as const,
  };
}

describe('toA2UICatalogDefinition', () => {
  it('carries schema and description while preserving renderer output without host context', () => {
    const source = entry('Widget');
    const definition = toA2UICatalogDefinition(source);
    expect(definition.props).toBe(source.props);
    expect(definition.acceptsChildren).toBe(false);
    expect(definition.description).toBe(source.description);
    expect(definition.render({ props: {}, children: () => undefined })).toBeNull();
    expect(definition.render).not.toBe(source.render);
  });

  it('does not carry the name — A2UI keys by it instead', () => {
    const source = {
      ...entry('Widget'),
      preview: { props: { label: 'Preview only' } },
    };
    // A personalization-free entry keeps the landed base shape; the key
    // appears only when an entry opts in (pinned in the personalization test
    // below and in catalog.types.test.ts for the generic path).
    expect(Object.keys(toA2UICatalogDefinition(source))).toEqual([
      'props',
      'acceptsChildren',
      'description',
      'render',
    ]);
  });

  it('applies host personalization after model-authored props', () => {
    let renderedProps: Record<string, unknown> | undefined;
    const source: CatalogEntry = {
      ...entry('Widget'),
      personalization: z.object({ showPayloads: z.boolean().default(false) }),
      render: ({ props }) => {
        renderedProps = props;
        return null;
      },
    };

    const definition = toA2UICatalogDefinition(source);
    expect(Object.keys(definition)).toEqual([
      'props',
      'acceptsChildren',
      'personalization',
      'description',
      'render',
    ]);
    definition.render({
      props: { label: 'Run', showPayloads: true },
      children: () => undefined,
      context: context({ showPayloads: false }),
    });

    expect(renderedProps).toEqual({ label: 'Run', showPayloads: false });
  });

});

describe('toA2UICatalog', () => {
  it('keys every entry by its name', () => {
    const catalog = toA2UICatalog([entry('Alpha'), entry('Beta')]);
    expect(Object.keys(catalog).sort()).toEqual(['Alpha', 'Beta']);
  });

  it('returns an empty object for an empty catalog rather than throwing', () => {
    expect(toA2UICatalog([])).toEqual({});
  });

  it('imports no A2UI SDK — P2 keeps third-party types off our boundary', async () => {
    const source = await import('node:fs').then((fs) =>
      fs.readFileSync(new URL('./catalog.ts', import.meta.url), 'utf8'),
    );
    expect(source).not.toMatch(/from ['"]@a2ui/);
    expect(source).not.toMatch(/createA2UICatalog\s*\(/);
  });

  it('does NOT filter on a2uiEligibility — the wholesale getCatalog() pattern stays intact', () => {
    // This is the regression this field must never cause: every existing
    // toA2UICatalog(getCatalog()) call site, in this repo's own README, its
    // docs, and its integration tests, predates the field and sets it on
    // nothing. If toA2UICatalog started filtering, all of them would go dark.
    const controlledOnly = entry('Alpha'); // a2uiEligibility unset
    expect(Object.keys(toA2UICatalog([controlledOnly]))).toEqual(['Alpha']);
  });
});

describe('isA2UIEligible', () => {
  it('is false for an entry that declares nothing — the safe default', () => {
    expect(isA2UIEligible(entry('Alpha'))).toBe(false);
  });

  it('is false for an entry explicitly marked controlled-only', () => {
    expect(isA2UIEligible({ ...entry('Alpha'), a2uiEligibility: 'controlled-only' })).toBe(false);
  });

  it('is true only for an entry explicitly marked a2ui-eligible', () => {
    expect(isA2UIEligible({ ...entry('Alpha'), a2uiEligibility: 'a2ui-eligible' })).toBe(true);
  });

  it('hardcodes the same default core exports, so a change to either fails loudly rather than drifting', () => {
    // isA2UIEligible() deliberately does NOT import DEFAULT_A2UI_ELIGIBILITY as
    // a value: packages/core/dist/browser/agent-ui-elements.js re-exports only
    // CATALOG_ID and getCatalog, and this package's own Blazor runtime bundle
    // externalizes @ahling_dev/agent-ui-core to that same file — a value import
    // of any other core export resolves for every consumer except pnpm
    // verify:nuget, which fails with a bare "does not provide an export
    // named" at runtime. This test is the tripwire that replaces the type
    // system's usual guarantee: if core's default ever changes, this goes red
    // here instead of the Blazor bundle silently keeping the old behaviour.
    expect('controlled-only').toBe(DEFAULT_A2UI_ELIGIBILITY);
  });
});

describe('filterA2UIEligible', () => {
  it('keeps only the entries explicitly marked eligible, in their original order', () => {
    const eligible = { ...entry('Beta'), a2uiEligibility: 'a2ui-eligible' as const };
    const result = filterA2UIEligible([entry('Alpha'), eligible, entry('Gamma')]);
    expect(result.map((e) => e.name)).toEqual(['Beta']);
  });

  it('returns nothing for a catalog where no entry has opted in', () => {
    expect(filterA2UIEligible([entry('Alpha'), entry('Beta')])).toEqual([]);
  });

  it('composes with toA2UICatalog as the deliberate model-safe path', () => {
    const eligible = { ...entry('Beta'), a2uiEligibility: 'a2ui-eligible' as const };
    const catalog = toA2UICatalog(filterA2UIEligible([entry('Alpha'), eligible]));
    expect(Object.keys(catalog)).toEqual(['Beta']);
  });
});
