import { describe, expect, it } from 'vitest';
import { SEARCH_WEIGHTS, scoreComponent, searchComponents, tokenize } from './search.js';
import type { CatalogComponentRecord } from './catalog-document.js';

function entry(overrides: Partial<CatalogComponentRecord>): CatalogComponentRecord {
  return {
    name: 'Example',
    tagName: 'aui-example',
    modulePath: 'dist/components/example/example.js',
    acceptsChildren: false,
    description: 'An entry.',
    status: 'stable',
    states: {},
    parts: [],
    properties: [],
    events: [],
    ...overrides,
  };
}

describe('intent tokenizer', () => {
  it('drops punctuation, case and the closed stop list', () => {
    expect(tokenize('Show a tool call that is awaiting approval!')).toEqual([
      'show',
      'tool',
      'call',
      'awaiting',
      'approval',
    ]);
  });

  it('drops words too short to discriminate', () => {
    expect(tokenize('an ok id')).toEqual([]);
  });
});

describe('scorer', () => {
  it('weighs whenToUse above the name, and the name above the description', () => {
    const tokens = tokenize('approval');
    const inWhenToUse = scoreComponent(entry({ whenToUse: 'Ask for approval.' }), tokens).score;
    const inName = scoreComponent(entry({ name: 'ApprovalCard', tagName: 'aui-approval-card' }), tokens).score;
    const inDescription = scoreComponent(entry({ description: 'Shows an approval.' }), tokens).score;

    expect(inWhenToUse).toBe(SEARCH_WEIGHTS.whenToUse);
    expect(inName).toBe(SEARCH_WEIGHTS.identity);
    expect(inDescription).toBe(SEARCH_WEIGHTS.description);
    expect(inWhenToUse).toBeGreaterThan(inName);
    expect(inName).toBeGreaterThan(inDescription);
  });

  it('counts a doNotUse match against the entry', () => {
    const tokens = tokenize('a passing confirmation');
    const neutral = scoreComponent(entry({ description: 'Shows a passing confirmation.' }), tokens);
    const warned = scoreComponent(
      entry({
        description: 'Shows a passing confirmation.',
        doNotUse: 'Do not use it for a passing confirmation.',
      }),
      tokens,
    );
    expect(warned.score).toBeLessThan(neutral.score);
    expect(warned.why).toContain('counter-indicated');
  });

  it('says which fields and which words earned the rank', () => {
    const { why } = scoreComponent(
      entry({ name: 'ToolCallCard', tagName: 'aui-tool-call-card', whenToUse: 'Show one tool call.' }),
      tokenize('show a tool call'),
    );
    expect(why).toContain('when to use: show, tool, call');
    expect(why).toContain('name or tag: tool, call');
  });

  it('matches a plural against its singular and does not match a short prefix', () => {
    expect(scoreComponent(entry({ whenToUse: 'One card.' }), tokenize('cards')).score).toBe(
      SEARCH_WEIGHTS.whenToUse,
    );
    // "tab" is three letters: too short to prefix-match "table", which is a
    // different component entirely.
    expect(scoreComponent(entry({ whenToUse: 'A table.' }), tokenize('tab')).score).toBe(0);
  });
});

describe('searchComponents', () => {
  const components = [
    entry({ name: 'Beta', tagName: 'aui-beta', whenToUse: 'Approve a thing.' }),
    entry({ name: 'Alpha', tagName: 'aui-alpha', whenToUse: 'Approve a thing.' }),
    entry({ name: 'Gamma', tagName: 'aui-gamma', description: 'Nothing relevant.' }),
  ];

  it('drops non-matching entries and breaks a score tie by name', () => {
    const hits = searchComponents(components, 'approve');
    expect(hits.map((hit) => hit.name)).toEqual(['Alpha', 'Beta']);
  });

  it('honours the limit and answers an intent of only stop words with nothing', () => {
    expect(searchComponents(components, 'approve', 1)).toHaveLength(1);
    expect(searchComponents(components, 'the a an')).toEqual([]);
  });
});
