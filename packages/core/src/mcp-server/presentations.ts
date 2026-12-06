import type { CatalogComponentRecord } from './catalog-document.js';

type Component = Pick<CatalogComponentRecord, 'preview' | 'presentation' | 'presentations'>;

/** The same named examples power the docs picker and MCP discovery. */
export function componentPresentations(component: Component) {
  const preview = component.preview;
  if (!preview) return [];
  const axes = (component.presentation ?? []).flatMap((option) => option.values.map((value) => ({
    name: `${option.name}:${value}`,
    property: option.name,
    value,
    description: option.description,
    props: { ...preview.props, [option.name]: value },
  })));
  return [...(component.presentations ?? []), ...axes];
}
