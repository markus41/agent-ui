import { readFile } from 'node:fs/promises';

// https://github.com/microsoft/vscode-custom-data — both HTML and CSS custom
// data are versioned "1.1" and share no other structure.
export const HTML_CUSTOM_DATA_VERSION = '1.1';
export const CSS_CUSTOM_DATA_VERSION = '1.1';

const GENERIC_TOKEN_NOTE = 'Semantic design token in the Agent UI Kit --aui-* cascade.';

function sorted(values) {
  return [...values].sort((left, right) => left.localeCompare(right));
}

function componentDocsHref(component) {
  return `docs-site/dist/components/${component.tagName}.html`;
}

/** Extracts the quoted string-literal members of a union type, e.g. `'"sm" | "md"'`. */
function enumValues(typeText) {
  if (typeof typeText !== 'string') return undefined;
  const values = typeText
    .split('|')
    .map((part) => part.trim())
    .map((part) => /^"([^"]*)"$/.exec(part)?.[1])
    .filter((value) => value !== undefined)
    .map((name) => ({ name }));
  return values.length > 0 ? values : undefined;
}

/**
 * Best-effort per-token notes recovered from `contract.ts`'s own section
 * comments: a comment run directly above a `'--aui-…':` declaration, that
 * does not open a new section (i.e. is not the first comment after a blank
 * line), documents that one token. Anything not recovered falls back to a
 * generic sentence — the artifact never omits a token for lack of prose.
 */
export function tokenNotesFromContractSource(source) {
  const start = source.indexOf('export const TOKEN_DEFAULTS');
  const body = start >= 0 ? source.slice(start) : source;
  const notes = new Map();
  let comment = [];
  let commentOpensSection = true;
  let lastWasBlank = true;
  let anyTokenSeen = false;

  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('} as const')) break;

    if (line.startsWith('//')) {
      if (comment.length === 0) commentOpensSection = !anyTokenSeen || lastWasBlank;
      comment.push(line.replace(/^\/\/\s?/, ''));
      lastWasBlank = false;
      continue;
    }

    const declared = /^'(--aui-[a-z0-9-]+)'\s*:/.exec(line);
    if (declared) {
      const name = declared[1];
      if (comment.length > 0) {
        if (!commentOpensSection) {
          notes.set(name, comment.join(' ').replace(/\s+/g, ' ').trim());
        }
        comment = [];
      }
      anyTokenSeen = true;
      lastWasBlank = false;
      continue;
    }

    lastWasBlank = line === '';
  }

  return notes;
}

export async function readTokenNotes(repoRoot) {
  const source = await readFile(`${repoRoot}/packages/tokens/src/contract.ts`, 'utf8');
  return tokenNotesFromContractSource(source);
}

/** VS Code HTML custom data (v1.1): one tag per catalog entry. */
export function htmlCustomData(catalog) {
  if (!Array.isArray(catalog?.components)) {
    throw new Error('Cannot generate html-custom-data.json from an incomplete core catalog.');
  }
  const components = [...catalog.components].sort((left, right) =>
    left.tagName.localeCompare(right.tagName),
  );

  const tags = components.map((component) => ({
    name: component.tagName,
    description: component.description,
    attributes: component.properties
      .filter((property) => property.attribute)
      .map((property) => {
        const values = enumValues(property.type);
        return {
          name: property.attribute,
          description: property.description ?? '',
          ...(values ? { values } : {}),
        };
      })
      .sort((left, right) => left.name.localeCompare(right.name)),
    references: [
      { name: 'Catalog reference', url: 'docs/components/catalog.md' },
      { name: 'Documentation page', url: componentDocsHref(component) },
    ],
  }));

  return { version: HTML_CUSTOM_DATA_VERSION, tags };
}

/** VS Code CSS custom data (v1.1): every `--aui-*` token plus every `::part()` name. */
export function cssCustomData(catalog, tokenDefaults, tokenNotes = new Map()) {
  if (!Array.isArray(catalog?.components)) {
    throw new Error('Cannot generate css-custom-data.json from an incomplete core catalog.');
  }
  if (!tokenDefaults || typeof tokenDefaults !== 'object') {
    throw new Error('Cannot generate css-custom-data.json without the token contract.');
  }

  const properties = sorted(Object.keys(tokenDefaults)).map((name) => ({
    name,
    description: `${tokenNotes.get(name) ?? GENERIC_TOKEN_NOTE} Default: ${tokenDefaults[name]}.`,
  }));

  const tagsByPart = new Map();
  for (const component of catalog.components) {
    for (const part of component.parts ?? []) {
      if (!tagsByPart.has(part)) tagsByPart.set(part, new Set());
      tagsByPart.get(part).add(component.tagName);
    }
  }

  const pseudoElements = sorted([...tagsByPart.keys()]).map((part) => ({
    name: `part(${part})`,
    description: `Shadow Part exposed as ::part(${part}) by ${sorted([...tagsByPart.get(part)]).join(', ')}.`,
  }));

  return { version: CSS_CUSTOM_DATA_VERSION, properties, pseudoElements };
}

export function stableEditorCustomDataJson(data) {
  return `${JSON.stringify(data, null, 2)}\n`;
}

/** Fail closed if either editor artifact drops a catalog entry or a declared token. */
export function assertEditorCustomData({ catalog, tokenDefaults, html, css }) {
  const htmlTags = new Set(html.tags.map((tag) => tag.name));
  for (const component of catalog.components) {
    if (!htmlTags.has(component.tagName)) {
      throw new Error(`html-custom-data.json is missing ${component.tagName}.`);
    }
  }

  const cssPropertyNames = new Set(css.properties.map((property) => property.name));
  for (const token of Object.keys(tokenDefaults)) {
    if (!cssPropertyNames.has(token)) {
      throw new Error(`css-custom-data.json is missing token ${token}.`);
    }
  }

  const pseudoDescriptions = css.pseudoElements.map((entry) => entry.description).join(' ');
  for (const component of catalog.components) {
    if (!pseudoDescriptions.includes(component.tagName)) {
      throw new Error(`css-custom-data.json pseudoElements omit ${component.tagName}.`);
    }
  }
}
