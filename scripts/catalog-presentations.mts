import { isDeepStrictEqual } from 'node:util';
import type { CatalogEntry } from '../packages/core/src/manifest.ts';
import type { CatalogComponentRecord } from '../packages/core/src/mcp-server/catalog-document.ts';

type Presentation = NonNullable<CatalogComponentRecord['presentations']>[number];
type PresentationGroup = Readonly<Record<string, readonly Presentation[]>>;

export function indexPresentations(entries: readonly CatalogEntry[], groups: readonly PresentationGroup[]) {
  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  const authored = new Map<string, readonly Presentation[]>();
  for (const group of groups) {
    for (const [name, presentations] of Object.entries(group)) {
      if (!byName.has(name)) throw new Error(`Unknown component in presentations: ${name}`);
      if (authored.has(name)) throw new Error(`Multiple presentation groups for ${name}`);
      authored.set(name, presentations);
    }
  }
  return authored;
}

export function validatePresentations(
  entry: CatalogEntry,
  preview: Presentation['props'],
  authored: readonly Presentation[],
): readonly Presentation[] {
  const seen = new Set(['preview', 'custom']);
  return authored.map((presentation) => {
    const { name, label, description } = presentation;
    const context = `${entry.name}/${name}`;
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name) || seen.has(name)) {
      throw new Error(`Invalid or duplicate presentation ID: ${context}`);
    }
    if (!label.trim() || !description.trim()) throw new Error(`Missing presentation copy: ${context}`);
    seen.add(name);
    const result = entry.props.strict().safeParse({ ...preview, ...presentation.props });
    if (!result.success) throw new Error(`Invalid props for ${context}: ${result.error.message}`);
    // A fixture can clear an optional field inherited from the base example.
    const props = Object.fromEntries(Object.entries(result.data).filter(([, value]) => value !== undefined));
    if (isDeepStrictEqual(preview, props)) throw new Error(`Presentation matches the default: ${context}`);
    if (!isDeepStrictEqual(props, JSON.parse(JSON.stringify(props)))) {
      throw new Error(`Presentation must round-trip as JSON: ${context}`);
    }
    return { name, label, description, props };
  });
}
