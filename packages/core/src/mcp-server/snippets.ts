import type { CatalogComponentRecord, CatalogPropertyRecord } from './catalog-document.js';

/**
 * Markup generators shared between `tools.ts` (`get_component_examples`) and
 * `scaffolding.ts` (`generate_usage`, `add_component`), split out so neither
 * tool module has to import the other.
 */

function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function htmlAttribute(property: CatalogPropertyRecord, value: unknown): string | undefined {
  const { attribute, kind } = property;
  if (!attribute) return undefined;
  if (kind === 'boolean' && value === true) return attribute;
  if ((kind === 'string' && typeof value === 'string') || (kind === 'number' && typeof value === 'number')) {
    return `${attribute}="${escapeAttribute(String(value))}"`;
  }
  return undefined;
}

function propertyScript(tag: string, props: Readonly<Record<string, unknown>>): string {
  const values = JSON.stringify(props, null, 2).replaceAll('<', '\\u003c');
  return `\n<script>\n{\n  const element = document.currentScript.previousElementSibling;\n  customElements.whenDefined('${tag}').then(() => Object.assign(element, ${values}));\n}\n</script>`;
}

/**
 * A controlled-mode snippet for one set of props.
 *
 * Attribute names come from the catalog's own `attribute` field rather than
 * from the prop name: a prop whose attribute differs, or which has none at
 * all, would otherwise produce a snippet that silently does nothing.
 */
export function htmlSnippet(
  component: CatalogComponentRecord,
  props: Readonly<Record<string, unknown>>,
): string {
  const attributes: string[] = [];
  const bindings: Record<string, unknown> = {};
  for (const property of component.properties) {
    const value = props[property.name];
    if (value === undefined) continue;
    const attribute = htmlAttribute(property, value);
    if (attribute) attributes.push(attribute);
    else bindings[property.name] = value;
  }
  const open = [component.tagName, ...attributes].join(' ');
  const markup = attributes.length > 1
    ? `<${component.tagName}\n  ${attributes.join('\n  ')}\n></${component.tagName}>`
    : `<${open}></${component.tagName}>`;
  return Object.keys(bindings).length ? markup + propertyScript(component.tagName, bindings) : markup;
}

/** Scoped controlled component example. The caller supplies the parent element. */
export function effectSnippet(
  component: CatalogComponentRecord,
  props: Readonly<Record<string, unknown>>,
): string {
  return `yield* mountControlled(${JSON.stringify(component.tagName)}, { parent, props: ${JSON.stringify(props)} });`;
}

/** A Lit `html` tagged-template usage of one component. */
export function litSnippet(
  component: CatalogComponentRecord,
  props: Readonly<Record<string, unknown>>,
): string {
  const bindings: string[] = [];
  for (const property of component.properties) {
    const value = props[property.name];
    if (value === undefined) continue;
    bindings.push(`  .${property.name}=\${${JSON.stringify(value)}}`);
  }
  return bindings.length === 0
    ? `html\`<${component.tagName}></${component.tagName}>\``
    : `html\`<${component.tagName}\n${bindings.join('\n')}\n></${component.tagName}>\``;
}
