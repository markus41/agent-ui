import { CATALOG_ID, getCatalog } from '@ahling_dev/agent-ui-core';
import { Effect } from 'effect';
import { html } from 'lit';
import { z } from 'zod';
import { toA2UICatalog } from './catalog.js';
import { beforeAll, expect, it } from 'vitest';
import { loadRealCatalog } from '../../../tools/guards/load-real-components.js';
import { mountEffectSurface } from './effect-surface.js';

const createMessage = {
  version: 'v0.9',
  createSurface: { surfaceId: 'review', catalogId: CATALOG_ID },
};
const updateMessage = {
  version: 'v0.9',
  updateComponents: {
    surfaceId: 'review',
    components: [{ id: 'root', component: 'SurfaceShell', state: 'ready', displayMode: 'inline' }],
  },
};

beforeAll(loadRealCatalog);

it('renders a catalog surface, rejects cross-surface messages and clears on scope close', async () => {
  const element = document.createElement('div');
  const mount = mountEffectSurface({
    element,
    surfaceId: 'review',
    onAction: () => Effect.void,
  });

  const stale = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const surface = yield* mount;
    expect(yield* surface.applyJson(JSON.stringify(createMessage))).toMatchObject({ accepted: true });
    expect(yield* surface.apply(updateMessage)).toMatchObject({ errors: [], renderable: true });
    expect(element.querySelector('aui-surface-shell')).toBeTruthy();
    const crossed = { ...updateMessage, updateComponents: { ...updateMessage.updateComponents, surfaceId: 'other' } };
    expect(yield* surface.apply(crossed)).toMatchObject({
      accepted: false,
      renderable: false,
      errors: [{ message: 'message targets another surface' }],
    });
    expect(yield* surface.apply(updateMessage)).toMatchObject({ errors: [], renderable: true });
    return surface;
  })));

  expect(element.childElementCount).toBe(0);
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const current = yield* mount;
    expect((yield* Effect.result(stale.apply(createMessage)))._tag).toBe('Failure');
    expect(yield* current.apply(createMessage)).toMatchObject({ accepted: true });
  })));
});

it('rejects malformed and oversized input before mutation', async () => {
  const element = document.createElement('div');
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const surface = yield* mountEffectSurface({
      element,
      surfaceId: 'review',
      limits: { maxMessageBytes: 128 },
      onAction: () => Effect.void,
    });
    for (const input of ['{', JSON.stringify('é'.repeat(100))]) {
      const result = yield* Effect.result(surface.applyJson(input));
      expect(result).toMatchObject({ _tag: 'Failure', failure: { operation: 'decode' } });
    }
    expect(yield* surface.apply(createMessage)).toMatchObject({ accepted: true, revision: 1 });
  })));
});

it('renders final A2UI 1.0 with bound text and accessible names', async () => {
  const element = document.createElement('div');
  const create = {
    version: '1.0',
    createSurface: {
      surfaceId: 'review',
      catalogId: CATALOG_ID,
      metadata: { extensions: { example: { enabled: true } } },
      dataModel: { label: 'Review changes' },
      components: [
        { id: 'root', component: 'SurfaceShell', state: 'ready', displayMode: 'inline', children: ['review-button'] },
        {
          id: 'review-button', component: 'Button', state: 'ready',
          label: { '@path': '/label' },
          '@catalogId': CATALOG_ID,
          '@accessibility': { label: { '@path': '/label' } },
        },
      ],
    },
  };
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const surface = yield* mountEffectSurface({
      element, surfaceId: 'review', acceptedVersions: ['1.0'], onAction: () => Effect.void,
    });
    const created = yield* surface.apply(create);
    expect(created, JSON.stringify(created.errors)).toMatchObject({ accepted: true, renderable: true });
    const button = element.querySelector('aui-button');
    expect(button?.closest('[data-a2ui-component]')?.getAttribute('aria-label'), element.innerHTML).toBe('Review changes');
    expect(yield* surface.apply({
      version: '1.0', updateDataModel: { surfaceId: 'review', path: '/label', value: 'Review again' },
    })).toMatchObject({ accepted: true, renderable: true });
    expect(element.querySelector('aui-button')).toBe(button);
    expect(button?.closest('[data-a2ui-component]')?.getAttribute('aria-label')).toBe('Review again');
    expect(yield* surface.apply({
      version: '1.0', deleteSurface: { surfaceId: 'review' },
    })).toMatchObject({ accepted: true, renderable: false });
    expect(element.querySelector('aui-button')).toBeNull();
  })));
  expect(element.childElementCount).toBe(0);
});

it('validates and renders each final-wire node in its explicitly mapped catalog', async () => {
  const element = document.createElement('div');
  const alternate = 'aui://test/alternate';
  const button = {
    acceptsChildren: false,
    props: z.object({ caption: z.string() }),
    description: 'Alternate button fixture.',
    render: ({ props }: { props: Record<string, unknown> }) => html`<span>${props.caption}</span>`,
  };
  const catalogs = { [CATALOG_ID]: toA2UICatalog(getCatalog()), [alternate]: { Button: button } };
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const surface = yield* mountEffectSurface({
      element, catalogs, acceptedVersions: ['1.0'], surfaceId: 'review', onAction: () => Effect.void,
    });
    const root = { id: 'root', component: 'SurfaceShell', state: 'ready', displayMode: 'inline', children: ['item'] };
    const item = { id: 'item', component: 'Button', caption: { '@path': '/caption' } };
    const initial = yield* surface.apply({
      version: '1.0',
      createSurface: {
        surfaceId: 'review', catalogId: CATALOG_ID, dataModel: { caption: 'Alternate catalog' },
        components: [root, { ...item, '@catalogId': alternate }],
      },
    });
    expect(initial).toMatchObject({ accepted: true, renderable: true, errors: [] });
    expect(element.textContent).toContain('Alternate catalog');
    const update = (catalogId: string) => surface.apply({
      version: '1.0', updateComponents: {
        surfaceId: 'review', components: [{ ...item, '@catalogId': catalogId }],
      },
    });
    expect(yield* update('aui://test/unmapped')).toMatchObject({
      accepted: false, revision: initial.revision, errors: [{ code: 'CATALOG_NOT_ALLOWED' }],
    });
    expect(yield* update(CATALOG_ID)).toMatchObject({
      accepted: false, revision: initial.revision, errors: [{ code: 'INVALID_COMPONENT' }],
    });
    expect(yield* update(alternate)).toMatchObject({ accepted: true, renderable: true, errors: [] });
  })));
  expect(element.childElementCount).toBe(0);
});
