/**
 * One entry, mounted many times, must not become many identical landmarks.
 *
 * Audit D-P1 (`landmark-unique`, WCAG 1.3.1). A component page mounts one
 * entry up to ten times -- the primary example, six state cards, three theme
 * swatches -- and the generator never re-labelled the repeats. On the
 * Transcript page that produced eight `<section>` landmarks all resolving to
 * the same accessible name, which a screen-reader user navigating by landmark
 * cannot tell apart.
 *
 * The rule this pins: the primary example keeps the component's own name, and
 * every repeat says which state or theme it is demonstrating.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPage } from './render-page.test-helper.mts';

/** Accessible names of the named landmarks inside every mount of `tag`. */
function landmarkNames(win, tag) {
  const names = [];
  for (const element of win.document.querySelectorAll(tag)) {
    const root = element.shadowRoot;
    if (!root) continue;
    const byId = new Map([...root.querySelectorAll('[id]')].map((node) => [node.id, node]));
    for (const landmark of root.querySelectorAll('section, [role="region"]')) {
      const labelledBy = landmark.getAttribute('aria-labelledby');
      const name = labelledBy
        ? labelledBy
            .split(/\s+/)
            .map((id) => byId.get(id)?.textContent?.trim() ?? '')
            .filter(Boolean)
            .join(' ')
        : (landmark.getAttribute('aria-label') ?? '').trim();
      // A <section> with no accessible name is not a landmark.
      if (name) names.push(name);
    }
  }
  return names;
}

test('every landmark on a component page has a distinct accessible name', async () => {
  // Transcript is the entry the audit measured: its shadow root carries a
  // named landmark and the page mounts it ten times.
  const win = await renderPage('components/aui-transcript.html');
  const names = landmarkNames(win, 'aui-transcript');

  // Non-vacuity: if the component stopped rendering a named landmark, or the
  // page stopped mounting it, the uniqueness assertion below would pass on an
  // empty list while proving nothing.
  assert.ok(names.length >= 4, `expected several mounted landmarks, saw ${names.length}`);

  const duplicates = names.filter((name, index) => names.indexOf(name) !== index);
  assert.deepEqual(duplicates, [], `landmarks sharing an accessible name: ${duplicates.join(', ')}`);

  await win.happyDOM.close();
});

test('the repeats name what they demonstrate, and the primary example keeps the plain name', async () => {
  const win = await renderPage('components/aui-transcript.html');
  const names = landmarkNames(win, 'aui-transcript');

  const plain = names.filter((name) => !name.includes(' — '));
  assert.equal(plain.length, 1, 'exactly one canonical mount keeps the component\'s own name');

  const themed = names.filter((name) => /— (light|dark|truedark) theme preview$/.test(name));
  assert.equal(themed.length, 3, 'one landmark per theme swatch, each saying which theme');

  const stated = names.filter((name) => / state preview$/.test(name));
  assert.ok(stated.length >= 1, 'state gallery cards say which state they are showing');

  await win.happyDOM.close();
});
