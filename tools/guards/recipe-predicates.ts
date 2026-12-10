import type { CatalogEntry } from '@ahling_dev/agent-ui-core';
import { flattenRecipeMarkup, parseRecipeMarkup } from '../../packages/core/src/recipes/markup.js';
import type { Recipe } from '../../packages/core/src/recipes/index.js';

/**
 * Pure predicates shared by every recipe guard test AND by that test's own
 * planted-violation cases — mirrors `tools/guards/manifest-predicates.ts`'s
 * convention for the catalog guards: one copy of each check, exercised both
 * against the real, non-vacuous `getRecipes()` output and against a
 * hand-built fixture `Recipe`-shaped object held only in memory, never
 * against a shipped recipe.
 */

export type RecipeLike = Pick<Recipe, 'name' | 'variants'>;

/** Every tag every variant's html uses, but is not a registered catalog tag. */
export function findUnknownTagViolations(
  recipes: readonly RecipeLike[],
  catalogTags: ReadonlySet<string>,
): string[] {
  const failures: string[] = [];
  for (const recipe of recipes) {
    for (const variant of recipe.variants) {
      let tags: readonly string[];
      try {
        tags = [...new Set(flattenRecipeMarkup(parseRecipeMarkup(variant.html)).map((n) => n.tag))];
      } catch (error) {
        failures.push(`${recipe.name} [${variant.name}]: ${(error as Error).message}`);
        continue;
      }
      for (const tag of tags) {
        if (!catalogTags.has(tag)) {
          failures.push(`${recipe.name} [${variant.name}]: <${tag}> is not a registered catalog tag`);
        }
      }
    }
  }
  return failures;
}

/** Every bound prop value that fails to parse against its element's real props schema. */
export function findPropSchemaViolations(
  recipes: readonly RecipeLike[],
  catalogByTag: ReadonlyMap<string, Pick<CatalogEntry, 'props'>>,
): string[] {
  const failures: string[] = [];
  for (const recipe of recipes) {
    for (const variant of recipe.variants) {
      let root;
      try {
        root = parseRecipeMarkup(variant.html);
      } catch {
        continue; // findUnknownTagViolations / a bad-markup guard reports this shape of failure
      }
      for (const node of flattenRecipeMarkup(root)) {
        const entry = catalogByTag.get(node.tag);
        if (!entry) continue; // reported by findUnknownTagViolations
        const bound = variant.data?.[node.id];
        if (bound === undefined) {
          failures.push(`${recipe.name} [${variant.name}]: id="${node.id}" (<${node.tag}>) has no bound data`);
          continue;
        }
        const result = entry.props.safeParse(bound);
        if (!result.success) {
          const issues = result.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`).join('; ');
          failures.push(`${recipe.name} [${variant.name}] id="${node.id}" (<${node.tag}>): ${issues}`);
        }
      }
    }
  }
  return failures;
}

/** Every `uses` entry that names a tag not registered in the real catalog. */
export function findUnknownUsesViolations(
  recipes: readonly Pick<Recipe, 'name' | 'uses'>[],
  catalogTags: ReadonlySet<string>,
): string[] {
  const failures: string[] = [];
  for (const recipe of recipes) {
    for (const tag of recipe.uses) {
      if (!catalogTags.has(tag)) failures.push(`${recipe.name}: uses names "${tag}", not a registered catalog tag`);
    }
  }
  return failures;
}

/**
 * The recipe module index (`recipes/index.ts`'s `RECIPE_MODULES`) against the
 * `<group>/<name>.recipe.ts` files actually on disk, both directions.
 */
export function findIndexDriftViolations(
  indexed: readonly string[],
  onDisk: readonly string[],
): string[] {
  const indexedSet = new Set(indexed);
  const diskSet = new Set(onDisk);
  const failures: string[] = [];
  for (const path of onDisk) {
    if (!indexedSet.has(path)) failures.push(`on disk but not indexed: ${path}`);
  }
  for (const path of indexed) {
    if (!diskSet.has(path)) failures.push(`indexed but missing on disk: ${path}`);
  }
  // A duplicate is drift too: the index array is meant to name each recipe file once.
  const seen = new Set<string>();
  for (const path of indexed) {
    if (seen.has(path)) failures.push(`indexed more than once: ${path}`);
    seen.add(path);
  }
  return failures.sort();
}

const VAR_USE = /var\(\s*(--[a-z0-9-]+)\s*(,)?/gi;

/** Every `--aui-*` custom property referenced in CSS text that is not a real contract token, or has no literal fallback. */
export function findUnresolvedTokenUsages(cssText: string, declaredTokens: ReadonlySet<string>): string[] {
  const failures: string[] = [];
  for (const match of cssText.matchAll(VAR_USE)) {
    const [, name, comma] = match;
    if (!name) continue;
    if (!declaredTokens.has(name)) failures.push(`${name} is not a declared --aui-* token`);
    else if (!comma) failures.push(`${name} has no literal fallback`);
  }
  return failures;
}
