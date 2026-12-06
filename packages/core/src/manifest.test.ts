import { describe, it, expect, beforeEach } from 'vitest';
import { z } from 'zod';
import {
  defineComponent, registerComponent, getCatalog, resetCatalog, DEFAULT_CATALOG_STATUS,
} from './manifest.js';

const validStates = {
  loading: { title: 'Loading rows' },
  streaming: { title: 'Receiving rows' },
  empty: { title: 'No rows yet', action: 'Add a row' },
  error: { title: 'Could not load rows', action: 'Retry' },
  offline: { title: 'Disconnected', action: 'Reconnect' },
  ready: { title: 'Rows' },
};

const validEntry = () =>
  defineComponent({
    name: 'ProbeCard',
    tagName: 'aui-probe-card',
    description: 'Renders a single probe value. Use inside a Row or Column.',
    props: z.object({
      label: z.string().describe('The visible label for the value.'),
    }),
    elementProperties: [{ name: 'label', kind: 'string' }],
    events: {},
    acceptsChildren: false,
    parts: [],
    personalization: null,
    states: validStates,
    render: () => 'probe',
  });

describe('catalog manifest', () => {
  beforeEach(() => resetCatalog());

  it('registers and returns an entry', () => {
    registerComponent(validEntry());
    expect(getCatalog().map((e) => e.name)).toEqual(['ProbeCard']);
  });

  it('rejects an entry with no description', () => {
    expect(() =>
      defineComponent({ ...validEntry(), description: '' }),
    ).toThrow(/description/i);
  });

  it('rejects a prop with no .describe()', () => {
    expect(() =>
      defineComponent({ ...validEntry(), props: z.object({ label: z.string() }) }),
    ).toThrow(/label.*describe/i);
  });

  it('rejects a prop that a generated consumer cannot forward to the element', () => {
    expect(() =>
      defineComponent({ ...validEntry(), elementProperties: [] }),
    ).toThrow(/not forwarded/i);
  });

  it('rejects an invalid custom-element identity', () => {
    expect(() =>
      defineComponent({ ...validEntry(), tagName: 'ProbeCard' as `aui-${string}` }),
    ).toThrow(/invalid custom-element tag/i);
  });

  it('rejects an entry missing a required state', () => {
    const { offline, ...rest } = validStates;
    expect(() =>
      defineComponent({ ...validEntry(), states: rest as typeof validStates }),
    ).toThrow(/offline/i);
  });

  it('rejects an entry with no renderer', () => {
    expect(() =>
      defineComponent({ ...validEntry(), render: undefined as never }),
    ).toThrow(/renderer/i);
  });

  it('rejects duplicate registration', () => {
    registerComponent(validEntry());
    expect(() => registerComponent(validEntry())).toThrow(/already registered/i);
  });

  it('requires a replacement pointer on a deprecated entry', () => {
    expect(() =>
      defineComponent({
        ...validEntry(),
        deprecated: { replacedBy: '', since: '0.6.0', removeAfter: '0.8.0' },
      }),
    ).toThrow(/replacedBy/i);
  });

  it.each(['since', 'removeAfter'] as const)(
    'requires %s on a deprecated entry — a deprecation with no window cannot be planned around',
    (field) => {
      const deprecated = { replacedBy: 'NewCard', since: '0.6.0', removeAfter: '0.8.0' };
      expect(() =>
        defineComponent({ ...validEntry(), deprecated: { ...deprecated, [field]: '  ' } }),
      ).toThrow(new RegExp(field, 'i'));
    },
  );

  it('accepts a deprecated entry that declares its full window', () => {
    expect(() =>
      defineComponent({
        ...validEntry(),
        deprecated: { replacedBy: 'NewCard', since: '0.6.0', removeAfter: '0.8.0' },
      }),
    ).not.toThrow();
  });

  it('defaults an entry with no declared status to stable', () => {
    expect(validEntry().status).toBeUndefined();
    expect(DEFAULT_CATALOG_STATUS).toBe('stable');
  });

  it('accepts an explicit lifecycle status', () => {
    expect(defineComponent({ ...validEntry(), status: 'experimental' }).status).toBe('experimental');
  });

  it('rejects a status outside the vocabulary, even past a cast', () => {
    expect(() =>
      defineComponent({ ...validEntry(), status: 'beta' as unknown as 'experimental' }),
    ).toThrow(/status/i);
  });

  it('rejects blank selection metadata rather than shipping an empty prompt line', () => {
    expect(() => defineComponent({ ...validEntry(), whenToUse: '   ' })).toThrow(/whenToUse/);
    expect(() => defineComponent({ ...validEntry(), doNotUse: '   ' })).toThrow(/doNotUse/);
  });

  it('rejects an empty, blank, duplicate or self-referential alternatives list', () => {
    expect(() => defineComponent({ ...validEntry(), alternatives: [] })).toThrow(/alternatives/i);
    expect(() => defineComponent({ ...validEntry(), alternatives: ['  '] })).toThrow(/blank/i);
    expect(() =>
      defineComponent({ ...validEntry(), alternatives: ['ActionCard', 'ActionCard'] }),
    ).toThrow(/duplicate/i);
    expect(() => defineComponent({ ...validEntry(), alternatives: ['ProbeCard'] })).toThrow(
      /itself/i,
    );
  });

  it('accepts selection metadata that names other entries', () => {
    const entry = defineComponent({
      ...validEntry(),
      whenToUse: 'Use it when one probe value is the whole answer.',
      doNotUse: 'Do not use it for a set of records.',
      alternatives: ['DataGrid'],
    });
    expect(entry.alternatives).toEqual(['DataGrid']);
  });

  it('requires unique, described named slots', () => {
    expect(() => defineComponent({ ...validEntry(), slots: [{ name: 'send glyph', description: 'Icon.' }] }))
      .toThrow(/invalid or duplicate slot/);
    expect(() => defineComponent({ ...validEntry(), slots: [{ name: 'actions', description: '  ' }] }))
      .toThrow(/needs a description/);
    expect(() => defineComponent({
      ...validEntry(),
      slots: [
        { name: 'actions', description: 'Actions.' },
        { name: 'actions', description: 'More actions.' },
      ],
    })).toThrow(/invalid or duplicate slot/);
  });

  it('rejects an entry whose state copy breaks the voice rules, at the definition site', () => {
    expect(() =>
      defineComponent({
        ...validEntry(),
        states: { ...validStates, error: { title: 'An error occurred' } },
      }),
    ).toThrow(/vague/i);
  });

  it('rejects an entry with no personalization decision, even past a cast that bypasses the type checker', () => {
    const { personalization, ...rest } = validEntry();
    expect(() => defineComponent(rest as unknown as ReturnType<typeof validEntry>)).toThrow(
      /personalization/i,
    );
  });

  it('validates a cast-bypassed entry at registerComponent too, not only at defineComponent', () => {
    // Skips defineComponent entirely, simulating a cast straight to CatalogEntry.
    const entry = { ...validEntry(), description: '' };
    expect(() => registerComponent(entry)).toThrow(/description/i);
    expect(getCatalog()).toEqual([]);
  });

  it('rejects preview props that do not satisfy the component schema', () => {
    const entry = {
      ...validEntry(),
      preview: { props: { label: 42 } },
    } as unknown as ReturnType<typeof validEntry>;

    expect(() => defineComponent(entry)).toThrow(/preview.*props/i);
  });
});
