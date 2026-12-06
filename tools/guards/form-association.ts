/**
 * Form association has to be true in three places at once, or not at all.
 *
 * An element that holds an answer says so to the BROWSER (`static
 * formAssociated`), to a HOST (the three form lifecycle callbacks — without
 * them a reset silently does nothing, and a disabled fieldset silently does
 * nothing), and to a MODEL or a developer reading the catalog (its
 * description). Any two of the three without the third is a component that
 * looks form-associated in one place and is not in another, which is worse
 * than one that never claimed it: a form quietly submits the wrong thing.
 *
 * Manifest-driven, with no list to maintain here. The set of form-associated
 * entries is DERIVED — from the registered class on one side and from the
 * catalog description on the other — so an entry added years from now is
 * covered the moment it is registered, and an entry that drops the claim is
 * caught the same day. There is no per-component opt-in to forget.
 */

/** What this guard needs from a catalog entry. */
export interface FormAssociationEntry {
  readonly tagName: string;
  readonly description: string;
}

/** The registered class behind a tag, as `customElements.get` returns it. */
export type ElementLookup = (
  tagName: string,
) => (Function & { readonly formAssociated?: unknown }) | undefined;

/** The three callbacks the platform looks up on the element DEFINITION. */
export const FORM_CALLBACKS = [
  'formResetCallback',
  'formDisabledCallback',
  'formStateRestoreCallback',
] as const;

/**
 * The words a form-associated entry's description must carry.
 *
 * One phrase, checked case-insensitively, so the catalog — and everything
 * generated from it: `llms.txt`, the agent skill, the VS Code custom data —
 * says which entries a `<form>` can actually collect.
 */
export const FORM_ASSOCIATION_PHRASE = 'form-associated';

function declaresFormAssociation(ctor: ReturnType<ElementLookup>): boolean {
  return ctor?.formAssociated === true;
}

function missingCallbacks(ctor: ReturnType<ElementLookup>): readonly string[] {
  const prototype = (ctor as { prototype?: Record<string, unknown> } | undefined)?.prototype;
  if (prototype === undefined) return [...FORM_CALLBACKS];
  return FORM_CALLBACKS.filter((name) => typeof prototype[name] !== 'function');
}

function claimsInDescription(entry: FormAssociationEntry): boolean {
  return entry.description.toLowerCase().includes(FORM_ASSOCIATION_PHRASE);
}

/**
 * Every disagreement between the three claims, as readable lines.
 *
 * An empty array is the guard passing. Entries whose tag is not registered at
 * all are skipped rather than reported: that is `component-reachability`'s
 * question, and reporting it here would make one defect fail two guards.
 */
export function findFormAssociationDefects(
  entries: readonly FormAssociationEntry[],
  lookup: ElementLookup,
): string[] {
  const defects: string[] = [];
  for (const entry of entries) {
    const ctor = lookup(entry.tagName);
    if (ctor === undefined) continue;
    const declared = declaresFormAssociation(ctor);
    const described = claimsInDescription(entry);

    if (declared && !described) {
      defects.push(
        `${entry.tagName}: static formAssociated is true, but its catalog description ` +
          `never says "${FORM_ASSOCIATION_PHRASE}", so nothing reading the catalog knows a ` +
          'form can collect it.',
      );
    }
    if (described && !declared) {
      defects.push(
        `${entry.tagName}: its catalog description claims "${FORM_ASSOCIATION_PHRASE}", but ` +
          'the class does not set static formAssociated = true, so a form ignores it entirely.',
      );
    }
    if (declared) {
      const missing = missingCallbacks(ctor);
      if (missing.length > 0) {
        defects.push(
          `${entry.tagName}: form-associated without ${missing.join(', ')}. The browser looks ` +
            'these up on the element definition, so a form reset or a disabled fieldset does ' +
            'nothing at all without them.',
        );
      }
    }
  }
  return defects;
}
