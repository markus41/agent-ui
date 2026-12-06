import { beforeAll, describe, expect, it } from 'vitest';
import { getCatalog } from '../../packages/core/src/manifest.js';
import { loadRealCatalog } from './load-real-components.js';

type LitConstructor = CustomElementConstructor & {
  elementProperties?: Map<PropertyKey, { state?: boolean }>;
};

describe('generated consumer binding authority', () => {
  beforeAll(loadRealCatalog);

  it('describes every public Lit property and no private reactive state', () => {
    for (const entry of getCatalog()) {
      const constructor = customElements.get(entry.tagName) as LitConstructor | undefined;
      expect(constructor, entry.tagName).toBeDefined();
      const publicProperties = [...(constructor?.elementProperties ?? [])]
        .filter(([, options]) => options.state !== true)
        .map(([name]) => String(name))
        .sort();
      const describedProperties = entry.elementProperties.map(({ name }) => name).sort();
      expect(describedProperties, entry.name).toEqual(publicProperties);
    }
  });

  it('keeps protocol-neutral element and custom-event identities unique', () => {
    const catalog = getCatalog();
    expect(new Set(catalog.map(({ tagName }) => tagName)).size).toBe(catalog.length);
    const events = catalog.flatMap(({ events }) => Object.values(events));
    expect(new Set(events.map(({ browserName }) => browserName)).size).toBe(events.length);
  });
});
