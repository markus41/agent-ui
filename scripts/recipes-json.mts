/**
 * Builds the exact `dist/recipes.json` document from a `Recipe[]` (already
 * sorted by name, as `getRecipes()` returns) plus the catalog id and package
 * version.
 *
 * A separate, pure module — rather than inlined in `build-packages.mts` —
 * because `tools/guards/recipes-determinism.test.ts` calls it too, to prove
 * the SAME serialization is byte-identical across two independent calls
 * without needing to re-run the whole package build to do it.
 */
export function recipesDocument<T>(recipes: readonly T[], catalogId: string, packageVersion: string) {
  return {
    catalogId,
    packageVersion,
    count: recipes.length,
    recipes,
  };
}

export function stableRecipesJson(recipes: readonly unknown[], catalogId: string, packageVersion: string) {
  return `${JSON.stringify(recipesDocument(recipes, catalogId, packageVersion), null, 2)}\n`;
}
