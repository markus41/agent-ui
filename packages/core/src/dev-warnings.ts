/**
 * Development-only diagnostics for compositions that render, but render wrong.
 *
 * The catalog already refuses to lie on screen: a Button with no label, a
 * Dialog with no heading and a Select with no options all fall back to a
 * designed state that says what is missing. That is the right thing for the
 * person looking at the surface and the wrong thing for the developer who
 * caused it — the error copy names the symptom ("it arrived with no words on
 * it") and never the cause ("you set `label` from a field that was empty"), and
 * an ActionCard with nothing in its `actions` slot renders a perfectly
 * plausible card whose consent gate is simply absent.
 *
 * So: one channel, off by default, that says the cause once.
 *
 * ### Why a module-level boolean and nothing else
 *
 *  - **Not `process.env.NODE_ENV`.** A browser bundle has no `process`, and
 *    this package is consumed directly by `<script type="module">` hosts, by
 *    esbuild, and by an MCP Apps widget document with `connect-src 'none'`.
 *    A bare `process.env` reference is a runtime ReferenceError in the first
 *    of those and dead weight the other two have to be configured to strip.
 *  - **Not a global (`globalThis.AUI_DEV`).** A global is a second place the
 *    state can be set from, which means two places that can disagree and a
 *    name that can collide. One exported switch, one owner.
 *  - **Not a build-time flag.** The whole point is that a consumer can turn
 *    this on in a deployed staging build without a different bundle.
 *
 * The cost when it is off is one boolean read per update per element. Every
 * check body sits behind `devWarningsEnabled()`, so a disabled build never
 * walks a slot, reads an attribute, or builds a message string.
 *
 * ### Turning it on
 *
 * ```ts
 * import { enableDevWarnings } from '@ahling_dev/agent-ui-core';
 * if (import.meta.env?.DEV) enableDevWarnings();
 * ```
 *
 * Enable it before the surfaces mount. Checks run after an update, so a
 * component that has already had its last update is not revisited.
 */

/** The one switch. See the module comment for why it is not anything else. */
let enabled = false;

/**
 * Which codes each element has already reported.
 *
 * Per INSTANCE, not per tag: two `aui-select` elements on one page are two
 * separate defects and a developer needs to hear about both. Per code as well,
 * so a component that updates sixty times a second says its one true thing
 * once. A `WeakMap` so an element that is torn down takes its record with it.
 */
const REPORTED = new WeakMap<Element, Set<string>>();

/** Every message starts with this, so one console filter finds all of them. */
export const DEV_WARNING_PREFIX = 'agent-ui-kit';

/** Turn development diagnostics on. Off is the default and the shipped state. */
export function enableDevWarnings(): void {
  enabled = true;
}

/** Turn development diagnostics off again. */
export function disableDevWarnings(): void {
  enabled = false;
}

/**
 * Whether diagnostics are on.
 *
 * Read by every check before it does any work — that is what makes the
 * production cost a boolean read rather than a slot walk.
 */
export function devWarningsEnabled(): boolean {
  return enabled;
}

/**
 * Report one composition defect on one element, at most once.
 *
 * Takes the ELEMENT rather than its tag name because deduplication is per
 * instance, which is not something a tag string can express — and the tag is
 * `element.localName`, the component's stable public identity, which is what
 * the message is written with either way.
 */
export function warnDev(element: Element, code: string, message: string): void {
  if (!enabled) return;
  let reported = REPORTED.get(element);
  if (reported === undefined) {
    reported = new Set();
    REPORTED.set(element, reported);
  }
  if (reported.has(code)) return;
  reported.add(code);
  // `console.warn`, never `throw`: a diagnostic that takes the page down is a
  // diagnostic people turn off. The surface is already rendering an honest
  // state; this only explains why.
  console.warn(`[${DEV_WARNING_PREFIX}] ${element.localName} (${code}): ${message}`);
}

/**
 * Whether the host element carries an ARIA name of its own.
 *
 * A component whose naming prop is empty is not automatically nameless: a host
 * may legitimately name the element from outside with `aria-label` or point at
 * visible words with `aria-labelledby`. Three components ask this question, so
 * they ask it in one place rather than three.
 */
export function hasAriaLabel(element: Element): boolean {
  return element.hasAttribute('aria-label') || element.hasAttribute('aria-labelledby');
}
