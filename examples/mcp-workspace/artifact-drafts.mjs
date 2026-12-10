export const artifactDraftApps = [
  { component: 'DocumentBuilder', directory: 'document-builder', property: 'document', title: 'Document drafting studio' },
  { component: 'WorkbookBuilder', directory: 'workbook-builder', property: 'workbook', title: 'Workbook drafting studio' },
  { component: 'DeckBuilder', directory: 'deck-builder', property: 'deck', title: 'Presentation drafting studio' },
].map(app => ({ ...app, id: app.property + '-draft', name: 'open_' + app.property + '_draft' }));

export function artifactDraftViews(catalog) {
  return artifactDraftApps.map(app => {
    const component = catalog.components.find(item => item.name === app.component);
    const fixture = component?.preview?.props?.[app.property];
    if (!fixture) throw new Error(`Missing preview data for ${app.component}.`);
    const title = fixture.design?.title ?? fixture.title;
    return {
      name: app.name,
      title: app.title,
      description: `Open a sample ${app.property} for editing in this app session.`,
      component: app.component,
      widgetId: app.id,
      input: 'none',
      sample: {},
      answer: () => ({
        text: `${title}. Open the MCP App to edit the sample ${app.property}. Draft changes stay in the current session.`,
        props: { [app.property]: app.property === 'workbook' ? { ...fixture, output: 'table' } : fixture, state: 'ready' },
      }),
    };
  });
}
