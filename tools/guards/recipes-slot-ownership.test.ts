import { beforeAll, expect, it } from 'vitest';
import { defineRecipe, type RecipeInput } from '../../packages/core/src/recipes/define.js';
import { loadRealCatalog } from './load-real-components.js';

beforeAll(loadRealCatalog);

const layout = {
  name: 'slot-ownership',
  title: 'Queue layout',
  summary: 'A list alongside its result.',
  group: 'application',
  category: 'data',
  states: ['ready', 'loading'],
  whenToUse: ['Show the queue next to the count.'],
} as const satisfies Omit<RecipeInput, 'uses' | 'variants'>;

it('points to a child whose named slot belongs to a different parent', () => {
  expect(() => defineRecipe({
    ...layout,
    uses: ['aui-section', 'aui-stack'],
    variants: [{
      name: 'default',
      html: '<aui-section id="root"><aui-stack id="item" slot="secondary"></aui-stack></aui-section>',
      data: { root: { state: 'ready' }, item: { state: 'ready' } },
    }],
  })).toThrow('child id="item" uses slot="secondary", which <aui-section> (id="root") does not declare');
});
