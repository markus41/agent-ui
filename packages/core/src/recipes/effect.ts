import type { RecipeNode } from './markup.js';

/** Project validated recipe data as TypeScript statements inside the caller's Effect.gen. */
export function generateRecipeEffect(
  root: RecipeNode,
  data: Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined,
): string {
  const lines: string[] = [];
  let count = 0;
  function visit(node: RecipeNode, parent: string): void {
    const variable = 'component' + ++count;
    const props = JSON.stringify(data?.[node.id] ?? {});
    lines.push(`const ${variable} = yield* mountControlled(${JSON.stringify(node.tag)}, { parent: ${parent}, props: ${props} });`);
    lines.push(`${variable}.element.id = ${JSON.stringify(node.id)};`);
    if (node.slot) lines.push(`${variable}.element.slot = ${JSON.stringify(node.slot)};`);
    for (const child of node.children) visit(child, variable + '.element');
  }
  visit(root, 'parent');
  return lines.join('\n');
}
