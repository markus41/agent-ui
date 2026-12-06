import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from './package-config.mts';
import {
  assertEditorCustomData,
  cssCustomData,
  htmlCustomData,
  stableEditorCustomDataJson,
  tokenNotesFromContractSource,
} from './editor-custom-data.mts';

const syntheticCatalog = {
  catalogId: 'aui://test/v1',
  packageVersion: '1.2.3',
  components: [
    {
      name: 'ProbeCard',
      tagName: 'aui-probe-card',
      description: 'Expose one probe. Second sentence should not appear in the index.',
      acceptsChildren: true,
      properties: [
        {
          name: 'size',
          attribute: 'size',
          description: 'Which size to render.',
          type: '"sm" | "md" | "lg"',
          source: 'props',
          required: true,
        },
        {
          name: 'label',
          attribute: 'label',
          description: 'Visible label.',
          type: 'string',
          source: 'props',
          required: true,
        },
      ],
      events: [],
      parts: ['root', 'label'],
      states: { ready: { title: 'Probe' } },
    },
    {
      name: 'OtherProbe',
      tagName: 'aui-other-probe',
      description: 'A second probe.',
      acceptsChildren: false,
      properties: [],
      events: [],
      parts: ['root'],
      states: { ready: { title: 'Other' } },
    },
  ],
};

test('htmlCustomData: one tag per entry, enum values, references', () => {
  const data = htmlCustomData(syntheticCatalog);
  assert.equal(data.version, '1.1');
  assert.equal(data.tags.length, 2);

  const probe = data.tags.find((tag) => tag.name === 'aui-probe-card');
  assert.equal(probe.description, syntheticCatalog.components[0].description);
  const sizeAttr = probe.attributes.find((attribute) => attribute.name === 'size');
  assert.deepEqual(
    sizeAttr.values.map((value) => value.name),
    ['sm', 'md', 'lg'],
  );
  const labelAttr = probe.attributes.find((attribute) => attribute.name === 'label');
  assert.equal(labelAttr.values, undefined);
  assert.ok(probe.references.some((reference) => reference.url.includes('aui-probe-card')));

  // determinism
  const again = htmlCustomData(syntheticCatalog);
  assert.equal(stableEditorCustomDataJson(data), stableEditorCustomDataJson(again));

  // every entry present
  const tagNames = new Set(data.tags.map((tag) => tag.name));
  for (const component of syntheticCatalog.components) {
    assert.ok(tagNames.has(component.tagName));
  }
});

test('cssCustomData: every token present with description and default, parts as pseudoElements', () => {
  const tokenDefaults = { '--aui-color-primary': '#3dd6d0', '--aui-space-1': '4px' };
  const notes = new Map([['--aui-color-primary', 'Roles.']]);
  const data = cssCustomData(syntheticCatalog, tokenDefaults, notes);
  assert.equal(data.version, '1.1');
  assert.equal(data.properties.length, Object.keys(tokenDefaults).length);

  const primary = data.properties.find((property) => property.name === '--aui-color-primary');
  assert.match(primary.description, /Roles\./);
  assert.match(primary.description, /#3dd6d0/);

  const space = data.properties.find((property) => property.name === '--aui-space-1');
  assert.match(space.description, /Semantic design token/);
  assert.match(space.description, /4px/);

  const rootPart = data.pseudoElements.find((entry) => entry.name === 'part(root)');
  assert.ok(rootPart);
  assert.match(rootPart.description, /aui-other-probe/);
  assert.match(rootPart.description, /aui-probe-card/);
  const labelPart = data.pseudoElements.find((entry) => entry.name === 'part(label)');
  assert.match(labelPart.description, /aui-probe-card/);
  assert.ok(!labelPart.description.includes('aui-other-probe'));

  // determinism
  const again = cssCustomData(syntheticCatalog, tokenDefaults, notes);
  assert.equal(stableEditorCustomDataJson(data), stableEditorCustomDataJson(again));
});

test('cssCustomData rejects a missing token contract', () => {
  assert.throws(() => cssCustomData(syntheticCatalog, null), /token contract/);
});

test('tokenNotesFromContractSource picks up an inline note, not a section heading', () => {
  const source = `
export const TOKEN_DEFAULTS = {
  // Roles
  '--aui-color-primary': '#3dd6d0',
  // The legible TEXT weight of the warning role.
  '--aui-color-warning-text': '#f2b544',
} as const;
`;
  const notes = tokenNotesFromContractSource(source);
  assert.ok(!notes.has('--aui-color-primary'), 'a section heading is not a per-token note');
  assert.match(notes.get('--aui-color-warning-text'), /legible TEXT weight/);
});

test('cssCustomData covers a token even with no contract comment above it', () => {
  const data = cssCustomData(syntheticCatalog, { '--aui-uncommented': '1px' }, new Map());
  assert.equal(data.properties.length, 1);
  assert.match(data.properties[0].description, /Semantic design token/);
  assert.match(data.properties[0].description, /1px/);
});

test('RED PROOF: assertEditorCustomData catches a catalog entry or token dropped from either artifact', () => {
  const tokenDefaults = { '--aui-color-primary': '#3dd6d0' };
  const html = htmlCustomData(syntheticCatalog);
  const css = cssCustomData(syntheticCatalog, tokenDefaults, new Map());

  // Green on the real, matched inputs.
  assert.doesNotThrow(() =>
    assertEditorCustomData({ catalog: syntheticCatalog, tokenDefaults, html, css }),
  );

  // Plant violation 1: an entry the catalog declares is dropped from html-custom-data.
  const missingTag = { ...html, tags: html.tags.filter((tag) => tag.name !== 'aui-other-probe') };
  assert.throws(
    () => assertEditorCustomData({ catalog: syntheticCatalog, tokenDefaults, html: missingTag, css }),
    /html-custom-data\.json is missing aui-other-probe/,
  );

  // Plant violation 2: a declared token is dropped from css-custom-data's properties.
  const missingToken = { ...css, properties: [] };
  assert.throws(
    () =>
      assertEditorCustomData({ catalog: syntheticCatalog, tokenDefaults, html, css: missingToken }),
    /css-custom-data\.json is missing token --aui-color-primary/,
  );

  // Plant violation 3: a part goes undocumented in pseudoElements.
  const missingPart = { ...css, pseudoElements: [] };
  assert.throws(
    () => assertEditorCustomData({ catalog: syntheticCatalog, tokenDefaults, html, css: missingPart }),
    /css-custom-data\.json pseudoElements omit aui-probe-card/,
  );
});

test('the built artifacts cover the entire catalog, are deterministic, and stay wired into the package', async () => {
  const catalog = JSON.parse(
    await readFile(join(REPO_ROOT, 'packages/core/dist/catalog.json'), 'utf8'),
  );
  const { TOKEN_DEFAULTS } = await import(
    pathToFileURL(join(REPO_ROOT, 'packages/tokens/dist/contract.js')).href
  );

  const htmlActual = JSON.parse(
    await readFile(join(REPO_ROOT, 'packages/core/dist/html-custom-data.json'), 'utf8'),
  );
  const cssActual = JSON.parse(
    await readFile(join(REPO_ROOT, 'packages/core/dist/css-custom-data.json'), 'utf8'),
  );

  const htmlExpected = htmlCustomData(catalog);
  assert.equal(stableEditorCustomDataJson(htmlExpected), stableEditorCustomDataJson(htmlActual));
  assert.equal(htmlActual.tags.length, catalog.components.length);
  assert.equal(cssActual.properties.length, Object.keys(TOKEN_DEFAULTS).length);
  assert.doesNotThrow(() =>
    assertEditorCustomData({ catalog, tokenDefaults: TOKEN_DEFAULTS, html: htmlActual, css: cssActual }),
  );

  const corePackage = JSON.parse(
    await readFile(join(REPO_ROOT, 'packages/core/package.json'), 'utf8'),
  );
  assert.equal(corePackage.exports['./html-custom-data.json'], './dist/html-custom-data.json');
  assert.equal(corePackage.exports['./css-custom-data.json'], './dist/css-custom-data.json');
});
