import type { CatalogDocument } from '../packages/core/src/mcp-server/catalog-document.ts';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from './package-config.mts';
import {
  assertCustomElementsManifest,
  componentTokenUsage,
  customElementsManifest,
  stableCustomElementsJson,
} from './custom-elements-manifest.mts';

const syntheticCatalog = {
  catalogId: 'aui://test/v1',
  packageVersion: '1.2.3',
  components: [
    {
      name: 'ProbeCard',
      tagName: 'aui-probe-card',
      description: 'Expose one probe.',
      acceptsChildren: true,
      slots: [{ name: 'actions', description: 'Projected action controls.' }],
      properties: [
        {
          name: 'label',
          attribute: 'label',
          reflects: true,
          description: 'Visible label.',
          type: 'string',
          source: 'props',
          required: true,
        },
      ],
      events: [
        {
          name: 'Activated',
          browserName: 'aui-probe-activated',
          description: 'Report activation.',
          detail: [
            {
              name: 'index',
              description: 'Activated index.',
              type: 'number',
              required: true,
            },
          ],
        },
      ],
      parts: ['root'],
      states: { ready: { title: 'Probe' }, loading: { title: 'Loading probe' } },
    },
  ],
};

test('generates deterministic standards-based component metadata', () => {
  const options = {
    '--aui-text': '#fff',
  };
  const first = customElementsManifest(syntheticCatalog, options, {
    'aui-probe-card': ['--aui-text'],
  });
  const second = customElementsManifest(syntheticCatalog, options, {
    'aui-probe-card': ['--aui-text'],
  });
  assert.equal(stableCustomElementsJson(first), stableCustomElementsJson(second));
  assert.equal(first.schemaVersion, '2.1.0');

  const module = first.modules[0];
  const declaration = module.declarations[0];
  assert.equal(module.path, 'dist/components/probe-card/probe-card.js');
  assert.equal(declaration.tagName, 'aui-probe-card');
  assert.deepEqual(declaration.members[0].type, { text: 'string' });
  assert.equal(declaration.members[0]['aui:reflects'], true);
  assert.equal(declaration.attributes[0].name, 'label');
  assert.equal(declaration.attributes[0].fieldName, 'label');
  assert.deepEqual(declaration.attributes[0].type, { text: 'string' });
  assert.equal(
    declaration.events[0].type.text,
    'CustomEvent<{ readonly "index": number }>',
  );
  assert.equal(declaration.events[0]['aui:detail'][0].type.text, 'number');
  assert.deepEqual(declaration.slots[0], {
    name: 'actions',
    description: 'Projected action controls.',
  });
  assert.equal(declaration.cssParts[0].name, 'root');
  assert.equal(declaration.cssProperties[0].name, '--aui-text');
  assert.equal(declaration['aui:states'][0].name, 'loading');
  assert.equal(module.exports[1].kind, 'custom-element-definition');
});

test('rejects artifact drift and undeclared tokens', () => {
  const expected = customElementsManifest(syntheticCatalog, { '--aui-text': '#fff' }, {
    'aui-probe-card': ['--aui-text'],
  });
  const drifted = structuredClone(expected);
  drifted.modules[0].declarations[0].description = 'Drifted.';
  assert.throws(
    () => assertCustomElementsManifest(expected, drifted),
    /drifted from the canonical component catalog/,
  );
  assert.throws(
    () => customElementsManifest(syntheticCatalog, {}, { 'aui-probe-card': ['--aui-text'] }),
    /undeclared token/,
  );
});

test('the built artifact covers the entire catalog and remains generated', async () => {
  const catalog: CatalogDocument = JSON.parse(
    await readFile(join(REPO_ROOT, 'packages/core/dist/catalog.json'), 'utf8'),
  );
  const actual = JSON.parse(
    await readFile(join(REPO_ROOT, 'packages/core/dist/custom-elements.json'), 'utf8'),
  );
  const { TOKEN_DEFAULTS } = await import(
    pathToFileURL(join(REPO_ROOT, 'packages/tokens/dist/contract.js')).href
  );
  const expected = customElementsManifest(
    catalog,
    TOKEN_DEFAULTS,
    await componentTokenUsage(catalog, REPO_ROOT),
  );
  assert.doesNotThrow(() => assertCustomElementsManifest(expected, actual));
  assert.equal(actual.modules.length, catalog.components.length);

  const declarations = actual.modules.flatMap((module) => module.declarations);
  const catalogByTag = new Map(
    catalog.components.map((component) => [component.tagName, component]),
  );
  assert.deepEqual(
    declarations.map((declaration) => declaration.tagName).sort(),
    [...catalogByTag.keys()].sort(),
  );
  for (const declaration of declarations) {
    const component = catalogByTag.get(declaration.tagName);
    assert.ok(component);
    assert.equal(declaration.customElement, true);
    assert.ok(declaration.members.every((member) => member.type?.text));
    assert.deepEqual(
      declaration.attributes.map((attribute) => attribute.name).sort(),
      component.properties
        .filter((property) => property.attribute)
        .map((property) => property.attribute)
        .sort(),
    );
    assert.ok(declaration.attributes.every((attribute) => attribute.type?.text));
    assert.ok(declaration.events.every((event) => event.type?.text.startsWith('CustomEvent<')));
    assert.ok(declaration.cssParts.length >= 2);
    assert.ok(declaration.cssProperties.length > 0);
    assert.equal(declaration['aui:states'].length, 6);
  }

  const corePackage = JSON.parse(
    await readFile(join(REPO_ROOT, 'packages/core/package.json'), 'utf8'),
  );
  assert.equal(corePackage.customElements, './dist/custom-elements.json');
  assert.equal(corePackage.exports['./custom-elements.json'], './dist/custom-elements.json');
  assert.ok(!stableCustomElementsJson(actual).includes('resetCatalog'));
});
