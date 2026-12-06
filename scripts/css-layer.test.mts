import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactCss, stripCssComments, wrapInComponentLayer } from './css-layer.mts';

test('compactCss collapses whitespace without touching selectors, values or strings', () => {
  const css = [
    '.a :host(:where([state=\'loading\'], [state=\'streaming\'])) > .b,',
    '  .c {',
    '    color: var(--aui-text, #f7f9fc);',
    '    content: "two  spaces";',
    '    grid-template-columns: 1fr auto;',
    '  }',
    '',
  ].join('\n');
  assert.equal(
    compactCss(css),
    '.a :host(:where([state=\'loading\'],[state=\'streaming\'])) > .b,.c{color:var(--aui-text,#f7f9fc);content:"two  spaces";grid-template-columns:1fr auto;}',
  );
});

test('compactCss keeps the space before a colon so descendant pseudo-selectors survive', () => {
  assert.equal(compactCss('.x :where(.y) { display: none; }'), '.x :where(.y){display:none;}');
});

test('the layer wrapper still opens and closes around compacted css', () => {
  const out = wrapInComponentLayer(compactCss(stripCssComments('/* c */ .a { color: red; }')));
  assert.equal(out, '@layer aui.components {\n.a{color:red;}\n}\n');
});
