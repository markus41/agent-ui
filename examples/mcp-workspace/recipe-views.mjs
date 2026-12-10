export const recipeApps = [
  {
    name: 'read_workspace_quotas',
    title: 'Workspace quotas',
    description: 'Read sample workspace consumption and quota limits.',
    recipe: 'quota-usage',
    variant: 'summary',
    fallback: ({ header, storage, exports, note }) =>
      [header.meta, `${storage.label}: ${storage.reading}`, `${exports.label}: ${exports.reading}`, note.text].join('\n'),
  },
  {
    name: 'read_contact_import_results',
    title: 'Contact import results',
    description: 'Read how many sample contact rows were imported, skipped, or rejected.',
    recipe: 'import-results',
    variant: 'summary',
    fallback: ({ header, counts, note }) =>
      [header.meta, ...counts.facts.map(({ term, value }) => `${term}: ${value}`), note.text].join('\n'),
  },
];

export function findAppRecipe(recipes, { recipe, variant }) {
  const definition = recipes.find(({ name }) => name === recipe);
  const selected = definition?.variants.find(({ name }) => name === variant);
  if (!selected) throw new Error(`Missing app recipe ${recipe}/${variant}. Rebuild the packages.`);
  return selected;
}

export function recipeViews(recipes) {
  return recipeApps.map(({ fallback, ...app }) => {
    const { data } = findAppRecipe(recipes, app);
    return {
      ...app,
      input: 'none',
      sample: {},
      answer: () => ({ text: fallback(data), props: data }),
    };
  });
}
