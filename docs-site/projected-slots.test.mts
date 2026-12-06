/**
 * What a component's named slots actually receive in the docs.
 *
 * Audit C-P0: every projected-children slot rendered one fixed string,
 * `Sample surface content`, carrying no `slot` attribute. ApprovalCard renders
 * `<slot name="evidence">` and `<slot name="actions">` and NO default slot, so
 * that span matched neither and disappeared: the page documenting the
 * catalog's human-consent checkpoint showed no approve control anywhere on it.
 * ActionCard -- the entry `docs/components/consent-boundary.md` names as the
 * one to use for any product safety control -- threads only `children('children')`
 * through its renderer, so its `actions` slot was unreachable from the docs
 * even in principle.
 *
 * These assertions are about the ALLOWED pattern being visible, which is the
 * reason the boundary rule exists: a consent control in a shadow root
 * disappears with the custom element, so the confirm and decline controls are
 * host-owned light DOM projected through the `actions` slot.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderPage, bundleSource } from './render-page.test-helper.mts';

/** The first mounted instance of `tag` on the page, and its light children. */
function firstMount(win, tag) {
  const element = win.document.querySelector(`[data-example-stage] ${tag}`);
  assert.ok(element, `expected a mounted <${tag}> in an example stage`);
  return element;
}

const childSummary = (element) =>
  [...element.children].map((child) => ({
    tag: child.tagName.toLowerCase(),
    slot: child.getAttribute('slot'),
    text: (child.textContent || '').trim(),
  }));

/** Nodes the shadow root's named slot actually resolved to. */
function assigned(element, slotName) {
  const slot = element.shadowRoot?.querySelector(`slot[name="${slotName}"]`);
  assert.ok(slot, `<${element.tagName.toLowerCase()}> should expose a "${slotName}" slot`);
  return slot.assignedNodes();
}

test('the placeholder string is gone from the shipped bundle', () => {
  assert.equal(
    bundleSource().includes('Sample surface content'),
    false,
    'the one fixed slot placeholder should no longer exist in docs-site/client/runtime.ts',
  );
});

test('ApprovalCard receives host-owned consent controls in its actions slot', async () => {
  const win = await renderPage('components/aui-approval-card.html');
  const card = firstMount(win, 'aui-approval-card');

  const actions = assigned(card, 'actions');
  assert.equal(actions.length, 2, 'a confirm and a decline control, both host-owned');
  assert.deepEqual(
    actions.map((node) => node.tagName.toLowerCase()),
    ['button', 'button'],
    'real buttons in light DOM -- the whole point of the consent boundary',
  );
  assert.deepEqual(
    actions.map((node) => node.textContent.trim()),
    ['Approve', 'Decline'],
  );
  for (const button of actions) {
    assert.ok(
      button.getAttribute('aria-label')?.includes('host-owned'),
      'each projected control is labelled and says whose it is',
    );
  }

  // The other named slot on this entry, which was equally unreachable before.
  assert.equal(assigned(card, 'evidence').length, 1);

  await win.happyDOM.close();
});

test('ActionCard fills the actions slot its own renderer never asks for', async () => {
  const win = await renderPage('components/aui-action-card.html');
  const card = firstMount(win, 'aui-action-card');

  // ActionCard threads only children('children'), so this slot can only be
  // reached by reading the rendered shadow root -- the regression guarded here.
  assert.deepEqual(
    assigned(card, 'actions').map((node) => node.textContent.trim()),
    ['Approve', 'Decline'],
  );

  // and the default slot still gets its body content, unnamed.
  const body = childSummary(card).filter((child) => child.slot === null);
  assert.equal(body.length, 1, 'exactly one default-slot child');
  assert.ok(body[0].text.length > 0);

  await win.happyDOM.close();
});

test('a non-consent actions slot is not labelled as a decision', async () => {
  const win = await renderPage('components/aui-page-header.html');
  const header = firstMount(win, 'aui-page-header');

  const labels = assigned(header, 'actions').map((node) => node.textContent.trim());
  assert.deepEqual(labels, ['Primary action', 'Secondary action']);
  // PageHeader and Dialog expose an `actions` slot for ordinary host controls.
  // Stamping a consent vocabulary on them would document a decision the
  // component never asks for -- the labels come from the entry's own prose.
  for (const label of labels) {
    assert.doesNotMatch(label, /approve|decline|consent/i);
  }

  await win.happyDOM.close();
});

test('InterruptPrompt receives a real host-owned input in its free-text slot', async () => {
  const win = await renderPage('components/aui-interrupt-prompt.html');
  const prompt = firstMount(win, 'aui-interrupt-prompt');

  const field = assigned(prompt, 'free-text');
  assert.equal(field.length, 1);
  assert.equal(field[0].tagName.toLowerCase(), 'textarea');
  assert.ok(field[0].getAttribute('aria-label'), 'a projected input carries its own label');

  await win.happyDOM.close();
});
