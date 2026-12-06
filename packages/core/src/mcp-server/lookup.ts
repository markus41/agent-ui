import type { CatalogComponentRecord } from './catalog-document.js';

/**
 * Tolerant lookup: a caller half-remembers a tag, a class name, or neither.
 * Split out of `tools.ts` so every tool module can share it without those
 * modules importing each other.
 */
export function findComponent(
  components: readonly CatalogComponentRecord[],
  selector: string,
): CatalogComponentRecord | undefined {
  const wanted = selector.trim().toLowerCase();
  const bare = wanted.replace(/^aui-/, '');
  return components.find((component) => {
    const tag = component.tagName.toLowerCase();
    const name = component.name.toLowerCase();
    const kebabName = component.name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
    return (
      tag === wanted ||
      tag === `aui-${bare}` ||
      name === wanted ||
      name === bare ||
      kebabName === bare
    );
  });
}
