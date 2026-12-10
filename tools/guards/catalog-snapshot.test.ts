import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import type { CatalogEntry } from '@ahling_dev/agent-ui-core';
import { snapshotCatalog } from './catalog-snapshot.js';

function entry(
  name: string,
  props: Record<string, z.ZodTypeAny>,
  extra: Partial<Pick<CatalogEntry, 'events' | 'slots' | 'parts'>> = {},
): CatalogEntry {
  return {
    name,
    tagName: `aui-${name.toLowerCase()}`,
    description: `Use ${name} inside a Surface.`,
    props: z.object(props),
    elementProperties: Object.keys(props).map((property) => ({
      name: property,
      kind: 'json' as const,
    })),
    events: extra.events ?? {},
    acceptsChildren: false,
    ...(extra.slots ? { slots: extra.slots } : {}),
    parts: extra.parts ?? [],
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

describe('snapshotCatalog', () => {
  it('records the catalog id', () => {
    expect(snapshotCatalog([], 'aui://agent-ui/v1').catalogId).toBe('aui://agent-ui/v1');
  });

  it('records every entry by name', () => {
    const snap = snapshotCatalog([entry('Alpha', {}), entry('Beta', {})], 'x');
    expect(Object.keys(snap.entries).sort()).toEqual(['Alpha', 'Beta']);
  });

  it('records each prop and whether it is optional', () => {
    const snap = snapshotCatalog(
      [entry('Alpha', { required: z.string(), optional: z.string().optional() })],
      'x',
    );
    expect(snap.entries.Alpha!.props).toEqual({
      required: { optional: false },
      optional: { optional: true },
    });
  });

  it('treats a defaulted prop as optional — a payload may omit it', () => {
    const snap = snapshotCatalog([entry('Alpha', { mode: z.string().default('a') })], 'x');
    expect(snap.entries.Alpha!.props.mode).toEqual({ optional: true });
  });

  it('records nothing about a prop beyond its name and optionality', () => {
    // Deliberately shallow. A snapshot that captured full Zod types would fail
    // on a widened enum or a loosened refinement — both of which are additive
    // and legal — and would push people to regenerate it routinely, which is
    // exactly how a snapshot guard stops meaning anything.
    const snap = snapshotCatalog([entry('Alpha', { kind: z.enum(['a', 'b']) })], 'x');
    expect(Object.keys(snap.entries.Alpha!.props.kind!)).toEqual(['optional']);
  });

  it('produces stable key order so a regeneration is a clean diff', () => {
    const a = snapshotCatalog([entry('Beta', { b: z.string(), a: z.string() }), entry('Alpha', {})], 'x');
    expect(Object.keys(a.entries)).toEqual(['Alpha', 'Beta']);
    expect(Object.keys(a.entries.Beta!.props)).toEqual(['a', 'b']);
  });

  it('records each event by its semantic key and browser name', () => {
    const snap = snapshotCatalog(
      [
        entry(
          'Alpha',
          {},
          {
            events: {
              Selected: {
                browserName: 'aui-alpha-selected',
                description: 'Report the selection.',
                detail: z.object({ id: z.string().describe('The selected id.') }),
              },
            },
          },
        ),
      ],
      'x',
    );
    expect(snap.entries.Alpha!.events).toEqual({ Selected: { browserName: 'aui-alpha-selected' } });
  });

  it('records nothing about an event beyond its key and browser name', () => {
    // Same reasoning as props: a widened detail field is additive, so
    // capturing detail shapes here would push people to regenerate routinely.
    const snap = snapshotCatalog(
      [
        entry(
          'Alpha',
          {},
          {
            events: {
              Selected: {
                browserName: 'aui-alpha-selected',
                description: 'Report the selection.',
                detail: z.object({ id: z.string().describe('The selected id.') }),
              },
            },
          },
        ),
      ],
      'x',
    );
    expect(Object.keys(snap.entries.Alpha!.events.Selected!)).toEqual(['browserName']);
  });

  it('records parts sorted, so reordering the declaration is not a diff', () => {
    const snap = snapshotCatalog([entry('Alpha', {}, { parts: ['root', 'control', 'label'] })], 'x');
    expect(snap.entries.Alpha!.parts).toEqual(['control', 'label', 'root']);
  });

  it('records named slots sorted, so reordering the declaration is not a diff', () => {
    const snap = snapshotCatalog([entry('Alpha', {}, {
      slots: [
        { name: 'toolbar', description: 'Toolbar.' },
        { name: 'attachments', description: 'Attachments.' },
      ],
    })], 'x');
    expect(snap.entries.Alpha!.slots).toEqual(['attachments', 'toolbar']);
  });

  it('records an entry with no events and no parts as empty, not absent', () => {
    const snap = snapshotCatalog([entry('Alpha', {})], 'x');
    expect(snap.entries.Alpha!.events).toEqual({});
    expect(snap.entries.Alpha!.slots).toEqual([]);
    expect(snap.entries.Alpha!.parts).toEqual([]);
  });

  it('records exactly props, events, slots and parts per entry', () => {
    const snap = snapshotCatalog([entry('Alpha', {})], 'x');
    expect(Object.keys(snap.entries.Alpha!)).toEqual(['props', 'events', 'slots', 'parts']);
  });
});
