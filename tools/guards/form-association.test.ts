import { describe, it, expect, beforeAll } from 'vitest';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import {
  findFormAssociationDefects,
  FORM_CALLBACKS,
  FORM_ASSOCIATION_PHRASE,
  type ElementLookup,
  type FormAssociationEntry,
} from './form-association.js';
import { loadRealCatalog } from './load-real-components.js';

/** A class that gets every part of the claim right, minus the overrides. */
function goodClass(overrides: { formAssociated?: unknown; drop?: readonly string[] } = {}) {
  class Fake {}
  const prototype = Fake.prototype as unknown as Record<string, unknown>;
  for (const name of FORM_CALLBACKS) {
    if (!(overrides.drop ?? []).includes(name)) prototype[name] = () => {};
  }
  return Object.assign(Fake, {
    formAssociated: 'formAssociated' in overrides ? overrides.formAssociated : true,
  });
}

function lookupOf(map: Record<string, ReturnType<typeof goodClass>>): ElementLookup {
  return (tagName) => map[tagName] as ReturnType<ElementLookup>;
}

const DESCRIBED: FormAssociationEntry = {
  tagName: 'aui-fake',
  description: `Collect one answer. Form-associated: in a form it submits its value.`,
};
const UNDESCRIBED: FormAssociationEntry = {
  tagName: 'aui-fake',
  description: 'Collect one answer.',
};

describe('form association guard', () => {
  it('passes a component that states the claim in all three places', () => {
    expect(
      findFormAssociationDefects([DESCRIBED], lookupOf({ 'aui-fake': goodClass() })),
    ).toEqual([]);
  });

  it('passes a component that makes the claim nowhere', () => {
    expect(
      findFormAssociationDefects(
        [UNDESCRIBED],
        lookupOf({ 'aui-fake': goodClass({ formAssociated: undefined, drop: FORM_CALLBACKS }) }),
      ),
    ).toEqual([]);
  });

  // The red proofs. Each plants exactly one of the three disagreements against
  // a fixture that is otherwise correct, so a passing assertion here is the
  // guard actually catching it rather than the fixture being wrong twice.
  it('catches a form-associated class whose description never says so', () => {
    const defects = findFormAssociationDefects(
      [UNDESCRIBED],
      lookupOf({ 'aui-fake': goodClass() }),
    );
    expect(defects).toHaveLength(1);
    expect(defects[0]).toContain(FORM_ASSOCIATION_PHRASE);
  });

  it('catches a description that claims form association the class does not set', () => {
    const defects = findFormAssociationDefects(
      [DESCRIBED],
      lookupOf({ 'aui-fake': goodClass({ formAssociated: undefined }) }),
    );
    expect(defects).toHaveLength(1);
    expect(defects[0]).toContain('does not set static formAssociated');
  });

  it('catches every missing form lifecycle callback by name', () => {
    for (const dropped of FORM_CALLBACKS) {
      const defects = findFormAssociationDefects(
        [DESCRIBED],
        lookupOf({ 'aui-fake': goodClass({ drop: [dropped] }) }),
      );
      expect(defects, `${dropped} was not reported`).toHaveLength(1);
      expect(defects[0]).toContain(dropped);
    }
  });

  it('says nothing about a tag that is not registered at all', () => {
    expect(findFormAssociationDefects([DESCRIBED], () => undefined)).toEqual([]);
  });

  describe('against the real catalog', () => {
    beforeAll(loadRealCatalog);

    it('every registered entry agrees with itself about form association', () => {
      const defects = findFormAssociationDefects(getCatalog(), (tagName) =>
        customElements.get(tagName),
      );
      expect(defects, defects.join('\n')).toEqual([]);
    });

    it('the ten U-061 entries are the ones a form can collect', () => {
      const associated = getCatalog()
        .map((entry) => entry.tagName)
        .filter((tagName) => (customElements.get(tagName) as { formAssociated?: unknown })
          ?.formAssociated === true)
        .sort();
      expect(associated).toEqual([
        'aui-checkbox',
        'aui-choice-row',
        'aui-file-upload',
        'aui-number-input',
        'aui-radio-group',
        'aui-select',
        'aui-slider',
        'aui-text-input',
        'aui-textarea',
        'aui-toggle',
      ]);
    });
  });
});
