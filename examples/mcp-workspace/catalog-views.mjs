import { views } from './views.mjs';
import { artifactDraftApps, artifactDraftViews } from './artifact-drafts.mjs';
import { catalogPreviewCopy } from './catalog-preview-document.mjs';

const sampleProps = {
  SplitShell: { primaryWidth: 128, min: 100, max: 168 },
  MembersTable: {
    members: [
      { id: 'm1', name: 'Morgan Lee', email: 'morgan@example.com', role: 'Owner', standing: 'active' },
      { id: 'm2', name: 'Ari Bell', email: 'ari@example.com', role: 'Can edit', standing: 'active' },
      { id: 'm3', name: 'Priya Raman', email: 'priya@example.com', role: 'Can view', standing: 'invited' },
      { id: 'm4', name: 'Tom Okafor', email: 'tom@example.com', role: 'Can view', standing: 'suspended' },
    ],
  },
  TextInput: { value: 'morgan@example.com' },
};

function words(key) {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ');
}

function describeValue(value, label) {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => describeValue(entry, `${label} ${index + 1}`));
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, entry]) => describeValue(entry, `${label} · ${words(key)}`));
  }
  if (value === null || value === undefined || value === '') return [];
  return [`${label}: ${typeof value === 'boolean' ? value ? 'yes' : 'no' : value}`];
}

/** Share catalog-derived demos between the browser gallery and the stdio host. */
export function catalogPreviewViews(catalog, widgets) {
  const covered = new Set(views.filter(view => !view.resourceId).map(view => view.component).filter(Boolean));
  const drafts = new Set(artifactDraftApps.map(app => app.id));
  const byComponent = new Map(widgets
    .filter(widget => widget.component && !widget.recipe && widget.id !== 'surface' && !drafts.has(widget.id))
    .map(widget => [widget.component, widget]));
  const previews = catalog.components.filter(component => !covered.has(component.name)).map(component => {
    const widget = byComponent.get(component.name);
    if (!widget || !component.preview?.props) throw new Error(`Missing widget or preview for ${component.name}`);
    const props = { ...component.preview.props, ...sampleProps[component.name] };
    const title = words(component.name);
    const text = [title, component.description, catalogPreviewCopy(component.tagName), ...Object.entries(props).flatMap(([key, value]) =>
      describeValue(value, words(key)),
    )].filter(Boolean).join('\n');
    return {
      name: 'preview_catalog_' + widget.id.replaceAll('-', '_'),
      title, description: component.description, component: component.name,
      widgetId: widget.id, previewTag: component.tagName, input: 'none', sample: {},
      answer: () => ({ text, props }),
    };
  });
  return [...artifactDraftViews(catalog), ...previews];
}
