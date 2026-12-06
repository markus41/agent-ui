import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from './package-config.mts';
import {
  BUNDLE_MARKER,
  GENERIC_SURFACE_COMPONENT,
  GENERIC_SURFACE_ID,
  WIDGET_URI_PREFIX,
  assertWidgetDocument,
  componentDirectory,
  externalHttpsReferences,
  widgetManifest,
} from './build-widgets.mts';

const { createUiResource } = await import(
  pathToFileURL(join(REPO_ROOT, 'packages/mcp-apps/dist/server.js')).href
);

/**
 * A synthetic catalog and synthetic documents, not the real build output: the
 * point of these tests is that the assertions FAIL on a bad document, and the
 * only way to have a bad document is to write one. Running the real build here
 * would prove the current catalog happens to be clean and prove nothing about
 * what happens when it stops being.
 */
const catalog = {
  schemaVersion: 1,
  packageVersion: '1.2.3',
  catalogId: 'aui://test/v1',
  components: [
    {
      name: 'ProbeCard',
      tagName: 'aui-probe-card',
      modulePath: 'dist/components/probe-card/probe-card.js',
      description: 'Expose one probe.',
    },
    {
      name: GENERIC_SURFACE_COMPONENT,
      tagName: 'aui-surface-shell',
      modulePath: 'dist/components/surface-shell/surface-shell.js',
      description: 'Hold one agent surface.',
    },
  ],
};

function validDocument(body = '') {
  return `<!doctype html>\n<html lang="en-US">\n<head><meta charset="utf-8"></head>\n<body>${body}\n<script type="module">const marker = "${BUNDLE_MARKER}";\nstartWidget();</script>\n</body>\n</html>\n`;
}

test('a well-formed document passes every assertion', () => {
  assert.doesNotThrow(() => assertWidgetDocument('probe-card', validDocument()));
});

test('a document with no doctype fails the build', () => {
  const html = validDocument().replace('<!doctype html>\n', '');
  assert.throws(() => assertWidgetDocument('probe-card', html), /no doctype/);
});

test('a non-ASCII byte fails the build, naming the character', () => {
  const html = validDocument('<p>\u2026</p>');
  assert.throws(() => assertWidgetDocument('probe-card', html), /non-ASCII character U\+2026 at index/);
});

test('a second </script sequence fails the build as a breakout', () => {
  const html = validDocument().replace('startWidget();', 'const s = "</script><img src=x onerror=alert(1)>";');
  assert.throws(() => assertWidgetDocument('probe-card', html), /2 "<\/script" sequences/);
});

test('a fetchable https reference fails the build and names it', () => {
  const html = validDocument('<img src="https://fonts.googleapis.com/css">');
  assert.throws(() => assertWidgetDocument('probe-card', html), /https:\/\/fonts\.googleapis\.com/);
});

test('a reserved non-resolvable host is not a fetchable reference', () => {
  // RFC 2606 / RFC 6761 names three components already use as a URL parse
  // base. Failing the build on those would be a false positive that makes
  // the assertion something people route around.
  assert.deepEqual(externalHttpsReferences('a https://aui.invalid/ b https://x.test/ c'), []);
  assert.deepEqual(externalHttpsReferences('https://images.example.com/a'), []);
  assert.deepEqual(externalHttpsReferences('https://cdn.jsdelivr.net/x'), ['https://cdn.jsdelivr.net']);
  assert.deepEqual(externalHttpsReferences('https://'), ['https://']);
});

test('a bundle without the host bridge marker fails the build', () => {
  const html = validDocument().replace(BUNDLE_MARKER, 'nothing-at-all');
  assert.throws(() => assertWidgetDocument('probe-card', html), /host bridge is missing/);
});

test('every problem is reported at once, not one per rebuild', () => {
  assert.throws(
    () => assertWidgetDocument('probe-card', '<html><body>\u2026</body></html>'),
    (error) =>
      error instanceof Error &&
      /no doctype/.test(error.message) &&
      /non-ASCII/.test(error.message) &&
      /host bridge is missing/.test(error.message),
  );
});

test('the component directory comes from the catalog module path', () => {
  assert.equal(componentDirectory(catalog.components[0]), 'probe-card');
  assert.throws(
    () => componentDirectory({ name: 'Broken', modulePath: 'somewhere/else.js' }),
    /unrecognised modulePath/,
  );
});

test('the manifest carries one ui:// descriptor per document, sorted, derived from the catalog', () => {
  const manifest = widgetManifest(
    catalog,
    [
      { id: GENERIC_SURFACE_ID, component: GENERIC_SURFACE_COMPONENT, html: validDocument() },
      { id: 'probe-card', component: 'ProbeCard', html: validDocument('<aui-probe-card></aui-probe-card>') },
    ],
    createUiResource,
  );

  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.packageVersion, catalog.packageVersion);
  assert.equal(manifest.catalogId, catalog.catalogId);
  assert.deepEqual(
    manifest.widgets.map((widget) => widget.id),
    ['probe-card', GENERIC_SURFACE_ID],
  );
  assert.deepEqual(manifest.widgets[0], {
    id: 'probe-card',
    component: 'ProbeCard',
    file: 'probe-card.html',
    resource: {
      uri: `${WIDGET_URI_PREFIX}probe-card`,
      name: 'ProbeCard',
      mimeType: 'text/html;profile=mcp-app',
      description: 'Expose one probe.',
      _meta: { ui: { prefersBorder: true } },
    },
  });
  // Every widget document paints a transparent body, so the manifest must say
  // it wants the host's ground rather than leave that to host defaults.
  assert.ok(manifest.widgets.every((widget) => widget.resource._meta.ui.prefersBorder === true));
  // The generic surface takes its prose from the shell's own catalog entry
  // rather than inventing any, which is what keeps the build free of
  // hand-written metadata.
  assert.equal(manifest.widgets[1].resource.description, 'Hold one agent surface.');
});

test('the manifest refuses a document that is not an HTML5 document', () => {
  assert.throws(
    () =>
      widgetManifest(catalog, [{ id: 'probe-card', component: 'ProbeCard', html: 'not a document' }], createUiResource),
    /HTML5 document/,
  );
});

test('the manifest refuses a component the catalog does not name', () => {
  assert.throws(
    () => widgetManifest(catalog, [{ id: 'ghost', component: 'Ghost', html: validDocument() }], createUiResource),
    /not in the catalog/,
  );
});

test('an empty manifest is a build failure, not an empty resources/list', () => {
  assert.throws(() => widgetManifest(catalog, [], createUiResource), /manifest is empty/);
});
