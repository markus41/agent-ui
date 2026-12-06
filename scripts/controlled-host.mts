import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { REPO_ROOT } from './package-config.mts';

function componentType(component) {
  const props = component.properties.map(({name}) => JSON.stringify(name)).join(' | ') || 'never';
  const required = component.properties.filter(p => p.required).map(p => JSON.stringify(p.name)).join(' | ') || 'never';
  const element = `import("./${component.modulePath.slice(5)}").${component.name}`;
  const events = component.events.map(event => {
    const fields = event.detail.map(field => `${JSON.stringify(field.name)}${field.required ? '' : '?'}: ${field.type}`);
    return `${JSON.stringify(event.browserName)}?: (event: CustomEvent<{ ${fields.join('; ')} }>) => void`;
  });
  return `  "${component.tagName}": { element: ${element}; props: Partial<Pick<${element}, ${props}>> & Pick<${element}, ${required}>; on: { ${events.join('; ')} } };`;
}

export async function writeControlledHost(catalog) {
  const out = join(REPO_ROOT, 'packages/core/dist');
  const bindings = catalog.components.map(c => {
    const props = JSON.stringify(c.properties.map(p => p.name));
    const events = JSON.stringify(c.events.map(e => e.browserName));
    return `  ["${c.tagName}", { load: () => import("./${c.modulePath.slice(5)}"), properties: ${props}, events: ${events} }]`;
  });
  await writeFile(join(out, 'controlled.js'), `import { mountBinding } from './browser/controlled.js';
const bindings = new Map([
${bindings.join(',\n')}
]);
export function mountControlled(tag, options) {
  return mountBinding(tag, bindings.get(tag), options);
}
`);
  await writeFile(join(out, 'controlled.d.ts'), `import type { Effect, Scope, Cause } from 'effect';
export interface ControlledCatalog {
${catalog.components.map(componentType).join('\n')}
}
export declare function mountControlled<Tag extends keyof ControlledCatalog>(
  tag: Tag, options: { parent: HTMLElement; fallback?: string; props: NoInfer<ControlledCatalog[Tag]['props']>; on?: NoInfer<ControlledCatalog[Tag]['on']> }
): Effect.Effect<{ element: ControlledCatalog[Tag]['element']; update(props: ControlledCatalog[Tag]['props']): void; focus(preventScroll?: boolean): boolean }, Cause.UnknownError, Scope.Scope>;
`);
}
