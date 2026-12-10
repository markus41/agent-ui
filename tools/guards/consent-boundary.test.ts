// @vitest-environment jsdom
/** jsdom for the same reason a11y.test.ts uses it — see that file's header. */
import { describe, it, expect, beforeAll } from 'vitest';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { mountEntry, focusableWithin } from './a11y-harness.js';
import { entryVariants, enumValuesOf } from './variants.js';

/**
 * The consent boundary, asserted as an ALLOWLIST.
 *
 * `aui-tool-call-card` renders its approve/decline pair inside its own
 * shadow root at `phase="awaiting-approval"` — filed as this repository's
 * issue #18, and the reason `aui-action-card` is chrome only, with the
 * confirm and decline controls projected as light-DOM children the host
 * application owns. A consent control that lives in a shadow root disappears
 * with the custom element: if the element is blocked, fails to upgrade, or
 * throws, the person loses the gate itself rather than merely its styling.
 *
 * The answer-capture components — ChoiceRow, Toggle — deliberately DO own
 * their controls, and that is fine: losing one loses an ANSWER, which can be
 * asked again. This guard is what keeps that distinction from eroding, and it
 * is an allowlist rather than a denylist on purpose. A denylist naming the
 * three new components would go quietly blind the moment a fourth answer
 * widget shipped; an allowlist fails the moment ANY entry outside it renders
 * a consent control, including one that does not exist yet.
 *
 * Finding ToolCallCard is also the non-vacuity proof: a detector that matched
 * nothing at all would otherwise report a perfectly clean catalog.
 */
const ENTRIES_ALLOWED_TO_RENDER_CONSENT = ['ToolCallCard'];

/**
 * Words a control uses when it is asking permission rather than recording an
 * answer. Listed literally, including ToolCallCard's own plain-language pair
 * ("Run it" / "Don't run it") — a list of abstract verbs alone would not see
 * the one real consent control in this catalog, and a guard that cannot see
 * the case it was written for is not a guard.
 */
export const CONSENT_PHRASES = [
  'approve',
  'decline',
  'deny',
  'reject',
  'confirm',
  'allow',
  'authorize',
  'authorise',
  'consent',
  'permit',
  'run it',
  "don't run",
  'do not run',
  'go ahead',
] as const;

export function isConsentLabel(label: string): boolean {
  const text = label.toLowerCase().replace(/\s+/g, ' ').trim();
  return CONSENT_PHRASES.some((phrase) => text.includes(phrase));
}

describe('consent boundary guard', () => {
  beforeAll(loadRealCatalog);

  it('only the allowlisted entries render a consent control inside their shadow root', async () => {
    const offenders = new Map<string, string[]>();
    let controlsSeen = 0;
    for (const entry of getCatalog()) {
      // Swept over prop variants, not one mount: ToolCallCard shows its
      // approval pair ONLY at phase="awaiting-approval", the exact blind spot
      // keyboard.test.ts records. A single default mount would find no
      // consent control anywhere and pass while measuring nothing.
      const { variants } = entryVariants(entry, { exclude: ['state'] });
      for (const props of variants) {
        const surface = await mountEntry(entry, 'ready', props);
        for (const node of focusableWithin(surface.root)) {
          controlsSeen += 1;
          const label =
            node.textContent?.trim() ||
            node.getAttribute('aria-label') ||
            node.getAttribute('title') ||
            '';
          if (isConsentLabel(label)) {
            offenders.set(entry.name, [...(offenders.get(entry.name) ?? []), label]);
          }
        }
        surface.cleanup();
      }
    }

    expect(controlsSeen, 'the sweep found no controls at all').toBeGreaterThan(0);
    expect(
      [...offenders.keys()].sort(),
      `entries rendering a consent control: ${[...offenders]
        .map(([name, labels]) => `${name} (${[...new Set(labels)].join(', ')})`)
        .join('; ')}\n\n` +
        'A control a person must approve belongs in ActionCard, projected from the host application"s ' +
        'light DOM — see this repository"s issue #18. An answer widget may own its controls; a consent ' +
        'gate may not.',
    ).toEqual(ENTRIES_ALLOWED_TO_RENDER_CONSENT);
  });

  it('only the allowlisted entries emit a consent decision', () => {
    // The other half of the same boundary, one level up: an entry could report
    // an approve/decline decision through its event contract without ever
    // rendering a button — a host-drawn control wired to a shadow-DOM
    // component would land exactly there.
    const offenders: string[] = [];
    let decisionsSeen = 0;
    for (const entry of getCatalog()) {
      for (const [eventName, event] of Object.entries(entry.events)) {
        for (const [field, values] of Object.entries(enumValuesOf(event.detail))) {
          if (!values.some((value) => isConsentLabel(value))) continue;
          decisionsSeen += 1;
          if (!ENTRIES_ALLOWED_TO_RENDER_CONSENT.includes(entry.name)) {
            offenders.push(`${entry.name}.${eventName}.${field}: ${values.join('/')}`);
          }
        }
      }
    }
    expect(decisionsSeen, 'no event in the catalog carries a decision at all').toBeGreaterThan(0);
    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  it.each(['Approve', 'Decline', 'Run it', "Don't run it", 'Allow this', 'Confirm and continue'])(
    'reads "%s" as a consent control',
    (label) => {
      expect(isConsentLabel(label)).toBe(true);
    },
  );

  it.each([
    'Revenue growth',
    'Operational execution',
    'Broad context',
    'Only actionable items',
    'How much context to carry',
    'Select row 1',
  ])('reads "%s" as an answer, not a consent control', (label) => {
    expect(isConsentLabel(label)).toBe(false);
  });
});
