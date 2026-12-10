import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { join } from 'node:path';
import { REPO_ROOT } from './package-config.mts';
import {
  agentSkillMarkdown,
  agentsFragmentMarkdown,
  assertLlmSurfaces,
  llmsTxt,
} from './llm-surfaces.mts';

const syntheticCatalog = {
  catalogId: 'aui://test/v1',
  packageVersion: '1.2.3',
  components: [
    {
      name: 'ProbeCard',
      tagName: 'aui-probe-card',
      description: 'Expose one probe. A second sentence that must not leak into the index line.',
      whenToUse: 'When showing exactly one probe.',
      doNotUse: 'When showing more than one probe.',
      alternatives: ['aui-other-probe'],
    },
    {
      name: 'OtherProbe',
      tagName: 'aui-other-probe',
      description: 'A second probe with no optional guidance fields at all.',
    },
  ],
};

// No machine-absolute filesystem path (POSIX or Windows) anywhere in the output.
function assertNoAbsolutePaths(text) {
  assert.doesNotMatch(text, /\/home\/|\/Users\/|\/root\/|[A-Za-z]:\\/);
}

test('llmsTxt: one line per entry, optional fields read defensively, deterministic', () => {
  const text = llmsTxt(syntheticCatalog);
  assertNoAbsolutePaths(text);

  const withGuidance = text.split('\n').find((line) => line.includes('aui-probe-card:'));
  assert.ok(withGuidance);
  assert.match(withGuidance, /Expose one probe\.( \|)/); // first sentence only
  assert.ok(!withGuidance.includes('A second sentence'));
  assert.match(withGuidance, /whenToUse: When showing exactly one probe\./);
  assert.match(withGuidance, /doNotUse: When showing more than one probe\./);
  assert.match(withGuidance, /alternatives: aui-other-probe/);
  assert.match(withGuidance, /import: @ahling_dev\/agent-ui-core\/components\/probe-card/);
  assert.match(withGuidance, /docs: docs-site\/dist\/components\/aui-probe-card\.html/);

  const withoutGuidance = text.split('\n').find((line) => line.includes('aui-other-probe:'));
  assert.ok(withoutGuidance);
  assert.ok(!withoutGuidance.includes('whenToUse:'));
  assert.ok(!withoutGuidance.includes('doNotUse:'));
  assert.ok(!withoutGuidance.includes('alternatives:'));

  assert.equal(text, llmsTxt(syntheticCatalog));
});

test('agentSkillMarkdown: frontmatter, one-sentence description, the required body sections, entry index', () => {
  const text = agentSkillMarkdown(syntheticCatalog);
  assertNoAbsolutePaths(text);

  assert.match(text, /^---\nname: agent-ui\ndescription: [^\n]+\n---\n/);
  const description = /description: ([^\n]+)/.exec(text)[1];
  assert.equal(description.split(/(?<=[.!?])\s/).length, 1, 'description is one sentence');

  assert.match(text, /## The three delivery modes/);
  assert.match(text, /Controlled/);
  assert.match(text, /Declarative/);
  assert.match(text, /Embedded/);
  assert.match(text, /## The consent boundary/);
  assert.match(text, /aui-action-card/);
  assert.match(text, /## The five states/);
  for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
    assert.match(text, new RegExp(state));
  }
  assert.match(text, /## The token rule/);
  assert.match(text, /--aui-\*/);
  assert.match(text, /## Entry index/);
  for (const component of syntheticCatalog.components) {
    assert.ok(text.includes(component.tagName));
  }

  assert.equal(text, agentSkillMarkdown(syntheticCatalog));
});

test('agentsFragmentMarkdown: short, states the token rule and count, points at the skill and llms.txt', () => {
  const text = agentsFragmentMarkdown(syntheticCatalog);
  assertNoAbsolutePaths(text);

  assert.match(text, /^## Agent UI \(Agent UI Kit\)/);
  assert.ok(text.includes(String(syntheticCatalog.components.length)));
  assert.match(text, /--aui-\*/);
  assert.match(text, /catalog\.json/);
  assert.match(text, /skills\/agent-ui\/SKILL\.md/);
  assert.match(text, /llms\.txt/);
  assert.ok(text.split('\n').length < 20, 'stays a short, pasteable block');

  assert.equal(text, agentsFragmentMarkdown(syntheticCatalog));
});

test('RED PROOF: assertLlmSurfaces catches an entry dropped from llms.txt or the skill index', () => {
  const llms = llmsTxt(syntheticCatalog);
  const skill = agentSkillMarkdown(syntheticCatalog);
  assert.doesNotThrow(() => assertLlmSurfaces({ catalog: syntheticCatalog, llms, skill }));

  const droppedFromLlms = llms.replaceAll('aui-other-probe', 'aui-deleted-probe');
  assert.throws(
    () => assertLlmSurfaces({ catalog: syntheticCatalog, llms: droppedFromLlms, skill }),
    /llms\.txt is missing aui-other-probe/,
  );

  const droppedFromSkill = skill.replaceAll('aui-probe-card', 'aui-deleted-probe');
  assert.throws(
    () => assertLlmSurfaces({ catalog: syntheticCatalog, llms, skill: droppedFromSkill }),
    /SKILL\.md entry index is missing aui-probe-card/,
  );
});

test('the built artifacts cover the entire catalog, are deterministic, and carry no absolute paths', async () => {
  const catalog = JSON.parse(
    await readFile(join(REPO_ROOT, 'packages/core/dist/catalog.json'), 'utf8'),
  );
  // U-164: llms.txt and the skill each carry one "Recipes" section, built
  // from the SAME dist/recipes.json this reads -- so this proof has to pass
  // it through too, or every recipe line here reads as a spurious drift.
  const recipesDocument = JSON.parse(
    await readFile(join(REPO_ROOT, 'packages/core/dist/recipes.json'), 'utf8'),
  );
  const recipes = recipesDocument.recipes;

  const llmsActual = await readFile(join(REPO_ROOT, 'packages/core/dist/llms.txt'), 'utf8');
  const skillActual = await readFile(
    join(REPO_ROOT, 'packages/core/dist/skills/agent-ui/SKILL.md'),
    'utf8',
  );
  const fragmentActual = await readFile(
    join(REPO_ROOT, 'packages/core/dist/AGENTS.fragment.md'),
    'utf8',
  );

  assert.equal(llmsActual, llmsTxt(catalog, recipes));
  assert.equal(skillActual, agentSkillMarkdown(catalog, recipes));
  assert.equal(fragmentActual, agentsFragmentMarkdown(catalog));
  // Each recipe line appears exactly once in each surface -- llms.txt and the
  // skill list recipes once, not twice.
  for (const recipe of recipes) {
    assert.equal(llmsActual.split(`\n- ${recipe.name}:`).length - 1, 1, `${recipe.name} in llms.txt`);
    assert.equal(skillActual.split(`\n- ${recipe.name}:`).length - 1, 1, `${recipe.name} in SKILL.md`);
  }

  assert.doesNotThrow(() =>
    assertLlmSurfaces({ catalog, llms: llmsActual, skill: skillActual }),
  );
  assert.ok(fragmentActual.includes(String(catalog.components.length)));

  assertNoAbsolutePaths(llmsActual);
  assertNoAbsolutePaths(skillActual);
  assertNoAbsolutePaths(fragmentActual);
});
