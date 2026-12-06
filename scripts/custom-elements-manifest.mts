import { readFile } from 'node:fs/promises';
import type { CatalogComponentRecord } from '../packages/core/src/mcp-server/catalog-document.ts';
import { join } from 'node:path';

// https://github.com/webcomponents/custom-elements-manifest/tree/v2.1.0
export const CUSTOM_ELEMENTS_SCHEMA_VERSION = '2.1.0';

const TOKEN_USE = /var\(\s*(--aui-[a-z0-9-]+)\b/g;
const FORBIDDEN_DECLARATION = /(^|[-_.])(test|fixture|mock|reset)([-_.]|$)/i;

function sorted(values) {
  return [...values].sort((left, right) => left.localeCompare(right));
}

function tokenUses(source) {
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  return [...code.matchAll(TOKEN_USE)].map((match) => match[1]);
}

function detailType(event) {
  if (event.detail.length === 0) return 'Record<string, never>';
  return `{ ${event.detail
    .map((field) => {
      const optional = field.required ? '' : '?';
      return `readonly ${JSON.stringify(field.name)}${optional}: ${field.type}`;
    })
    .join('; ')} }`;
}

function componentModulePath(component) {
  if (component.modulePath) return component.modulePath;
  const directory = component.tagName.slice('aui-'.length);
  return `dist/components/${directory}/${directory}.js`;
}

function componentDeclaration(component, tokens, tokenDefaults) {
  const members = component.properties.map((property) => ({
    kind: 'field',
    name: property.name,
    description: property.description,
    type: { text: property.type },
    privacy: 'public',
    'aui:source': property.source,
    'aui:required': property.required,
    ...(property.reflects ? { 'aui:reflects': true } : {}),
  }));

  const attributes = component.properties
    .filter((property) => property.attribute)
    .map((property) => ({
      name: property.attribute,
      fieldName: property.name,
      description: property.description,
      type: { text: property.type },
    }));

  return {
    kind: 'class',
    name: component.name,
    description: component.description,
    customElement: true,
    tagName: component.tagName,
    members,
    attributes,
    events: component.events.map((event) => ({
      name: event.browserName,
      description: event.description,
      type: { text: `CustomEvent<${detailType(event)}>` },
      'aui:semanticName': event.name,
      'aui:detail': event.detail.map((field) => ({
        name: field.name,
        description: field.description,
        type: { text: field.type },
        required: field.required,
      })),
    })),
    slots: component.slots
      ? component.slots.map((slot) => ({
          name: slot.name,
          description: slot.description,
        }))
      : component.acceptsChildren
        ? [{ name: '', description: 'Content projected into the default slot.' }]
        : [],
    cssParts: component.parts.map((name) => ({
      name,
      description: `Public styling region exposed as ::part(${name}).`,
    })),
    cssProperties: tokens.map((name) => ({
      name,
      description: `Semantic design token consumed by ${component.tagName}.`,
      default: tokenDefaults[name],
    })),
    'aui:states': Object.entries<CatalogComponentRecord['states'][string]>(component.states)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, copy]) => ({
        name,
        title: copy.title,
        ...(copy.detail ? { detail: copy.detail } : {}),
        ...(copy.action ? { action: copy.action } : {}),
      })),
    // The window belongs in the editor tooltip too: "deprecated" with no date
    // is a warning a consumer cannot schedule work against.
    ...(component.deprecated
      ? {
          deprecated:
            `Use ${component.deprecated.replacedBy} instead. ` +
            `Deprecated in ${component.deprecated.since}; ` +
            `removable no earlier than ${component.deprecated.removeAfter}.`,
        }
      : {}),
  };
}

/** Generate Custom Elements Manifest v1 data from the protocol-neutral catalog. */
export function customElementsManifest(catalog, tokenDefaults, tokensByTag = {}) {
  if (!catalog?.catalogId || !catalog?.packageVersion || !Array.isArray(catalog.components)) {
    throw new Error('Cannot generate custom-elements.json from an incomplete core catalog.');
  }

  const components = [...catalog.components].sort((left, right) =>
    left.tagName.localeCompare(right.tagName),
  );
  const tags = new Set();
  const modules = components.map((component) => {
    if (!/^aui-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(component.tagName)) {
      throw new Error(`Invalid custom-element tag ${component.tagName}.`);
    }
    if (!tags.add(component.tagName)) throw new Error(`Duplicate custom-element tag ${component.tagName}.`);
    const tokens = sorted(new Set(tokensByTag[component.tagName] ?? []));
    for (const token of tokens) {
      if (!Object.hasOwn(tokenDefaults, token)) {
        throw new Error(`${component.tagName} consumes undeclared token ${token}.`);
      }
    }
    const path = componentModulePath(component);
    return {
      kind: 'javascript-module',
      path,
      declarations: [componentDeclaration(component, tokens, tokenDefaults)],
      exports: [
        {
          kind: 'js',
          name: component.name,
          declaration: { name: component.name, module: path },
        },
        {
          kind: 'custom-element-definition',
          name: component.tagName,
          declaration: { name: component.name, module: path },
        },
      ],
    };
  });

  return {
    schemaVersion: CUSTOM_ELEMENTS_SCHEMA_VERSION,
    modules,
    'aui:catalogId': catalog.catalogId,
    'aui:packageVersion': catalog.packageVersion,
  };
}

/** Discover the contract tokens each component consumes without a hand-maintained list. */
export async function componentTokenUsage(catalog, repoRoot) {
  const usage = {};
  for (const component of catalog.components) {
    const directory = component.modulePath
      ? component.modulePath.split('/').at(-2)
      : component.tagName.slice('aui-'.length);
    const componentRoot = join(repoRoot, 'packages', 'core', 'src', 'components', directory);
    const source = [
      await readFile(join(componentRoot, `${directory}.ts`), 'utf8'),
      await readFile(join(componentRoot, `${directory}.css`), 'utf8'),
    ].join('\n');
    usage[component.tagName] = sorted(new Set(tokenUses(source)));
  }
  return usage;
}

export function stableCustomElementsJson(manifest) {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** Fail closed if the published artifact differs from the canonical generated form. */
export function assertCustomElementsManifest(expected, actual) {
  if (actual?.schemaVersion !== CUSTOM_ELEMENTS_SCHEMA_VERSION) {
    throw new Error(`custom-elements.json schemaVersion is not ${CUSTOM_ELEMENTS_SCHEMA_VERSION}.`);
  }
  const declarations = actual.modules?.flatMap((module) => module.declarations ?? []) ?? [];
  const forbidden = declarations
    .map((declaration) => declaration.name)
    .filter((name) => FORBIDDEN_DECLARATION.test(name));
  if (forbidden.length > 0) {
    throw new Error(`custom-elements.json exposes test-only declarations: ${forbidden.join(', ')}.`);
  }
  const expectedBytes = stableCustomElementsJson(expected);
  const actualBytes = stableCustomElementsJson(actual);
  if (actualBytes !== expectedBytes) {
    throw new Error('custom-elements.json drifted from the canonical component catalog.');
  }
}
