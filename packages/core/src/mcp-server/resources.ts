import { summarize } from './catalog-document.js';
import type { CatalogSource } from './source.js';

/**
 * The read side: the same published artifacts the tools project, offered whole
 * so a client can attach one to a conversation instead of calling a tool per
 * question. Every URI is under one `catalog://` scheme — a resource list is a
 * menu, and a menu whose entries come from different schemes reads as a menu
 * of different things.
 */

export const CATALOG_RESOURCE_URI = 'catalog://components';
export const LLMS_RESOURCE_URI = 'catalog://llms.txt';
export const SKILL_RESOURCE_URI = 'catalog://skill';
const DOCS_URI_PREFIX = 'docs://';

const COMPONENT_URI_PREFIX = `${CATALOG_RESOURCE_URI}/`;

export function componentResourceUri(tag: string): string {
  return `${COMPONENT_URI_PREFIX}${tag}`;
}

/** `docs://<relative path>`, e.g. `docs://mcp-apps/catalog-server.md`. */
export function docResourceUri(path: string): string {
  return `${DOCS_URI_PREFIX}${path}`;
}

export interface ResourceDescriptor {
  readonly uri: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly mimeType: string;
}

export interface ResourceContents {
  readonly uri: string;
  readonly mimeType: string;
  readonly text: string;
}

/**
 * Derived from the catalog, never hand-listed: an entry added to the manifest
 * is addressable here on the next build with nothing else to remember.
 */
export function listResources(source: CatalogSource): readonly ResourceDescriptor[] {
  return [
    {
      uri: CATALOG_RESOURCE_URI,
      name: 'catalog.json',
      title: 'Component catalog',
      description: `The whole published catalog: ${source.catalog.components.length} entries with props, events, parts, states and worked examples.`,
      mimeType: 'application/json',
    },
    {
      uri: LLMS_RESOURCE_URI,
      name: 'llms.txt',
      title: 'Catalog index for models',
      description: 'One line per entry: description, selection guidance, import path, docs link.',
      mimeType: 'text/plain',
    },
    {
      uri: SKILL_RESOURCE_URI,
      name: 'SKILL.md',
      title: 'Agent UI skill',
      description: 'How to pick an entry, wire the tokens, and choose a delivery mode.',
      mimeType: 'text/markdown',
    },
    ...source.docs.map((doc) => ({
      uri: docResourceUri(doc.path),
      name: doc.path,
      title: doc.path,
      description: `Hand-written guide, ${doc.path}, as shipped in the package.`,
      mimeType: 'text/markdown',
    })),
    ...source.catalog.components.map((component) => ({
      uri: componentResourceUri(component.tagName),
      name: component.tagName,
      title: component.name,
      description: summarize(component.description),
      mimeType: 'application/json',
    })),
  ];
}

export function readResource(source: CatalogSource, uri: string): ResourceContents | undefined {
  if (uri === CATALOG_RESOURCE_URI) {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(source.catalog, null, 2),
    };
  }
  if (uri === LLMS_RESOURCE_URI) return { uri, mimeType: 'text/plain', text: source.llmsTxt };
  if (uri === SKILL_RESOURCE_URI) return { uri, mimeType: 'text/markdown', text: source.skill };
  if (uri.startsWith(DOCS_URI_PREFIX)) {
    const path = uri.slice(DOCS_URI_PREFIX.length);
    const doc = source.docs.find((entry) => entry.path === path);
    return doc ? { uri, mimeType: 'text/markdown', text: doc.text } : undefined;
  }
  if (!uri.startsWith(COMPONENT_URI_PREFIX)) return undefined;

  const tag = uri.slice(COMPONENT_URI_PREFIX.length);
  const component = source.catalog.components.find((entry) => entry.tagName === tag);
  if (!component) return undefined;
  return { uri, mimeType: 'application/json', text: JSON.stringify(component, null, 2) };
}
