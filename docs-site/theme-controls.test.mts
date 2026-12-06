/**
 * The theme switch, driven the way a browser drives it.
 *
 * This loads a REAL generated page and evaluates the REAL bundled client
 * script inside it, rather than re-implementing the theme logic and asserting
 * against the re-implementation. The defect this pins was invisible to any
 * test that did not run the shipped bundle against the shipped markup:
 *
 *   `applyTheme` records the current choice on `<html>` as `data-theme-choice`
 *   — the same attribute `lib/layout.mts` marks the four toggle BUTTONS with.
 *   The loop that reflects pressed state then selected `[data-theme-choice]`
 *   bare, matched `document.documentElement` along with the buttons, and set
 *   `aria-pressed` on `<html>`. `aria-pressed` is allowed only on the
 *   `role=button` family, so every page on the site carried an axe-critical
 *   `aria-allowed-attr` violation (WCAG 4.1.2 Name, Role, Value) in every
 *   theme. Reported live on `/`, `/catalog/index.html`, `/catalog/playground.html`,
 *   a component page, and `/catalog/accessibility.html`.
 *
 * The page and the bundle both have to already exist: run `pnpm docs:site`
 * first, exactly as `site.test.mts` requires.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPage } from './render-page.test-helper.mts';

/** The four choices `lib/layout.mts` renders, in its order. */
const CHOICES = ['system', 'light', 'dark', 'truedark'];

test('the theme switch never puts aria-pressed on <html>', async () => {
  const win = await renderPage('index.html');
  const root = win.document.documentElement;

  // The state really is recorded on <html> -- that is the behaviour the fix
  // keeps. Without this the assertion below could pass on a page where the
  // theme script never ran at all.
  assert.ok(
    CHOICES.includes(root.getAttribute('data-theme-choice')),
    `<html> should carry the current choice; got "${root.getAttribute('data-theme-choice')}"`,
  );

  assert.equal(
    root.hasAttribute('aria-pressed'),
    false,
    'aria-pressed is valid only on the role=button family, never on <html> (axe aria-allowed-attr, WCAG 4.1.2)',
  );

  await win.happyDOM.close();
});

test('exactly one theme button reports itself pressed, and it is the current choice', async () => {
  const win = await renderPage('index.html');
  const buttons = [...win.document.querySelectorAll('button[data-theme-choice]')];

  // Non-vacuity: a selector typo here would silently assert over an empty set.
  assert.equal(buttons.length, CHOICES.length, 'the masthead renders one button per theme choice');

  const pressed = buttons.filter((button) => button.getAttribute('aria-pressed') === 'true');
  assert.equal(pressed.length, 1, 'a radio-style toggle group has exactly one pressed control');
  assert.equal(
    pressed[0].dataset.themeChoice,
    win.document.documentElement.getAttribute('data-theme-choice'),
    'the pressed button is the one naming the choice recorded on <html>',
  );

  await win.happyDOM.close();
});

test('clicking a theme button moves both the pressed state and the choice, and still spares <html>', async () => {
  const win = await renderPage('index.html');
  const root = win.document.documentElement;
  const target = win.document.querySelector('button[data-theme-choice="truedark"]');
  assert.ok(target, 'the True dark button exists');

  target.click();
  await win.happyDOM.waitUntilComplete();

  assert.equal(root.getAttribute('data-theme-choice'), 'truedark');
  assert.equal(root.getAttribute('data-theme'), 'truedark');
  assert.equal(target.getAttribute('aria-pressed'), 'true');
  assert.equal(
    [...win.document.querySelectorAll('button[data-theme-choice]')].filter(
      (button) => button.getAttribute('aria-pressed') === 'true',
    ).length,
    1,
  );
  // The regression is a re-entrancy bug: it reappeared on every applyTheme
  // call, not only the first, so re-check after a real click.
  assert.equal(root.hasAttribute('aria-pressed'), false);

  await win.happyDOM.close();
});
