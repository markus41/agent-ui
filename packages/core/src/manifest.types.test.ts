import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { defineComponent, type CatalogDispatchDetail } from './manifest.js';

const typedEntry = defineComponent({
  name: 'TypedProbe',
  tagName: 'aui-typed-probe',
  description: 'Render nested typed data and report typed selections.',
  props: z.object({
    title: z.string().describe('The visible title.'),
    rows: z
      .array(z.object({ id: z.string(), score: z.number(), selected: z.boolean().optional() }))
      .describe('The scored rows to render.'),
    tone: z.enum(['neutral', 'danger']).optional().describe('The visual emphasis.'),
  }),
  elementProperties: [
    { name: 'title', kind: 'string' },
    { name: 'rows', kind: 'json' },
    { name: 'tone', kind: 'string' },
    { name: 'density', kind: 'string' },
    { name: 'visibleMetrics', kind: 'json' },
  ],
  events: {
    RowSelected: {
      browserName: 'aui-typed-probe-row-selected',
      description: 'Report the selected row.',
      detail: z.object({
        id: z.string().describe('The selected row id.'),
        index: z.number().int().describe('The selected row index.'),
      }),
    },
    Cleared: {
      browserName: 'aui-typed-probe-cleared',
      description: 'Report why the selection was cleared.',
      detail: z.object({
        reason: z.enum(['user', 'reset']).describe('What cleared the selection.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: [],
  personalization: z.object({
    density: z
      .enum(['comfortable', 'compact'])
      .describe('How tightly this person likes rows packed.'),
    visibleMetrics: z
      .array(z.enum(['score', 'rank']))
      .describe('The metrics this person has chosen to show.'),
  }),
  states: {
    loading: { title: 'Loading rows' },
    streaming: { title: 'Receiving rows' },
    empty: { title: 'No rows yet', action: 'Add a row' },
    error: { title: 'Could not load rows', action: 'Retry' },
    offline: { title: 'Disconnected', action: 'Reconnect' },
    ready: { title: 'Rows' },
  },
  preview: { props: { title: 'Scores', rows: [], tone: 'neutral' } },
  render: ({ props, dispatch }) => {
    expectTypeOf(props.title).toEqualTypeOf<string>();
    expectTypeOf(props.rows[0]?.score).toEqualTypeOf<number | undefined>();
    expectTypeOf(props.tone).toEqualTypeOf<'neutral' | 'danger' | undefined>();
    expectTypeOf(props.density).toEqualTypeOf<'comfortable' | 'compact' | undefined>();
    expectTypeOf(props.visibleMetrics).toEqualTypeOf<('score' | 'rank')[] | undefined>();
    dispatch?.({ id: 'row-1', index: 0 });
    dispatch?.({ reason: 'reset' });

    // @ts-expect-error -- props are inferred from the Zod schema, not an open record.
    void props.missing;
    // @ts-expect-error -- personalization values retain their declared schema.
    void (props.density === 'spacious');
    // @ts-expect-error -- the selected event requires a string id.
    dispatch?.({ id: 1, index: 0 });
    // @ts-expect-error -- only declared event detail shapes may be dispatched.
    dispatch?.({ reason: 'timeout' });
    return props.title;
  },
});

type TypedDispatch = CatalogDispatchDetail<typeof typedEntry.events>;

describe('generic catalog typing', () => {
  it('keeps the runtime entry shape while retaining schema inference', () => {
    expect(typedEntry.name).toBe('TypedProbe');
    expect(Object.keys(typedEntry)).toEqual([
      'name',
      'tagName',
      'description',
      'props',
      'elementProperties',
      'events',
      'acceptsChildren',
      'parts',
      'personalization',
      'states',
      'preview',
      'render',
    ]);
    expectTypeOf<TypedDispatch>().toEqualTypeOf<
      { id: string; index: number } | { reason: 'user' | 'reset' }
    >();
  });
});
