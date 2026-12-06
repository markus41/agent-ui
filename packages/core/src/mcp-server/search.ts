import type { CatalogComponentRecord } from './catalog-document.js';

/**
 * Intent search over the catalog's own selection metadata.
 *
 * The ranking is deliberately a small, readable scorer rather than an
 * embedding: the thing being searched is eighty short, hand-written fields
 * whose whole purpose is to say when an entry is the right choice, and a
 * caller that cannot see WHY a hit ranked where it did cannot correct a bad
 * pick. Every hit therefore carries the fields and the words that earned it.
 *
 * The weights encode the catalog's own hierarchy of evidence: `whenToUse` was
 * written to answer exactly this question, the name and tag are what a caller
 * usually half-remembers, `description` says what the entry IS rather than
 * when to reach for it, and `doNotUse` is evidence AGAINST — an entry whose
 * "do not use it for…" sentence describes the stated intent should not win on
 * the strength of sharing that vocabulary.
 */
export const SEARCH_WEIGHTS = {
  whenToUse: 6,
  identity: 5,
  description: 2,
  alternatives: 1,
  doNotUse: -4,
} as const;

export interface SearchHit {
  readonly tag: string;
  readonly name: string;
  readonly status: string;
  readonly summary: string;
  readonly score: number;
  /** Which fields matched which words — the reason this entry ranked here. */
  readonly why: string;
}

/**
 * Words that carry no selection signal in a UI intent. Short and closed on
 * purpose: an over-eager stop list silently deletes the one word that
 * separated two entries.
 */
const STOPWORDS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'and',
  'are',
  'for',
  'from',
  'has',
  'have',
  'her',
  'his',
  'its',
  'let',
  'need',
  'not',
  'one',
  'she',
  'that',
  'the',
  'their',
  'them',
  'they',
  'this',
  'use',
  'user',
  'using',
  'want',
  'was',
  'were',
  'what',
  'when',
  'which',
  'with',
  'you',
  'your',
]);

const MIN_TOKEN_LENGTH = 3;
const MIN_PREFIX_LENGTH = 5;

export function tokenize(text: string): readonly string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= MIN_TOKEN_LENGTH && !STOPWORDS.has(word));
}

/** "cards" and "card" are the same word for this purpose; nothing more. */
function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function fieldIndex(...texts: readonly (string | undefined)[]): ReadonlySet<string> {
  const index = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    for (const word of tokenize(text)) index.add(stem(word));
  }
  return index;
}

function matches(token: string, index: ReadonlySet<string>): boolean {
  if (index.has(token)) return true;
  if (token.length < MIN_PREFIX_LENGTH) return false;
  for (const word of index) {
    if (word.length >= MIN_PREFIX_LENGTH && (word.startsWith(token) || token.startsWith(word))) {
      return true;
    }
  }
  return false;
}

const FIELD_LABELS: Readonly<Record<keyof typeof SEARCH_WEIGHTS, string>> = {
  whenToUse: 'when to use',
  identity: 'name or tag',
  description: 'description',
  alternatives: 'alternatives',
  doNotUse: 'counter-indicated by do not use',
};

const FIELD_ORDER = ['whenToUse', 'identity', 'description', 'alternatives', 'doNotUse'] as const;

export function scoreComponent(
  component: CatalogComponentRecord,
  intentTokens: readonly string[],
): { readonly score: number; readonly why: string } {
  const indexes: Readonly<Record<keyof typeof SEARCH_WEIGHTS, ReadonlySet<string>>> = {
    whenToUse: fieldIndex(component.whenToUse),
    identity: fieldIndex(component.name.replace(/([a-z0-9])([A-Z])/g, '$1 $2'), component.tagName),
    description: fieldIndex(component.description),
    alternatives: fieldIndex((component.alternatives ?? []).join(' ')),
    doNotUse: fieldIndex(component.doNotUse),
  };

  let score = 0;
  const matched = new Map<keyof typeof SEARCH_WEIGHTS, string[]>();
  for (const raw of new Set(intentTokens.map(stem))) {
    for (const field of FIELD_ORDER) {
      if (!matches(raw, indexes[field])) continue;
      score += SEARCH_WEIGHTS[field];
      const words = matched.get(field) ?? [];
      words.push(raw);
      matched.set(field, words);
    }
  }

  const why = FIELD_ORDER.filter((field) => matched.has(field))
    .map((field) => `${FIELD_LABELS[field]}: ${(matched.get(field) ?? []).join(', ')}`)
    .join('; ');
  return { score, why: why || 'no field matched the stated intent' };
}

export const DEFAULT_SEARCH_LIMIT = 5;

export function searchComponents(
  components: readonly CatalogComponentRecord[],
  intent: string,
  limit: number = DEFAULT_SEARCH_LIMIT,
  summary: (component: CatalogComponentRecord) => string = (component) => component.description,
): readonly SearchHit[] {
  const intentTokens = tokenize(intent);
  if (intentTokens.length === 0) return [];
  return components
    .map((component) => {
      const { score, why } = scoreComponent(component, intentTokens);
      return {
        tag: component.tagName,
        name: component.name,
        status: component.status,
        summary: summary(component),
        score,
        why,
      };
    })
    .filter((hit) => hit.score > 0)
    // Name breaks a tie so the same intent always returns the same order; a
    // search whose result depends on catalog insertion order is untestable.
    .sort((left, right) => right.score - left.score || left.name.localeCompare(right.name))
    .slice(0, limit);
}
