/**
 * A small in-house fuzzy matcher for short labels.
 *
 * Deliberately not a dependency: the palette matches a few hundred host-supplied
 * labels per keystroke, and what a person needs back is an order that puts the
 * obvious hit first plus the spans to highlight. A contiguous hit beats a
 * scattered one, an earlier hit beats a later one, and a hit on a word start
 * beats a hit mid-word. Nothing here allocates per character beyond the ranges.
 */

/** A half-open `[start, end)` span of the matched text. */
export type MatchRange = readonly [number, number];

export type FuzzyMatch = {
  readonly score: number;
  readonly ranges: readonly MatchRange[];
};

function isWordStart(text: string, index: number): boolean {
  if (index === 0) return true;
  const previous = text.charAt(index - 1);
  return /[\s\-_./:]/.test(previous) || (previous === previous.toLowerCase() && text.charAt(index) !== text.charAt(index).toLowerCase());
}

/**
 * Matches `query` against `text`, case-insensitively.
 *
 * Returns `null` when the query's characters do not all occur in order. An
 * empty (or whitespace-only) query matches everything with a zero score and no
 * ranges, so an unfiltered list keeps its authored order.
 */
/**
 * Lower-cases `text` only when that keeps every index the same, so a range
 * found in the folded copy still points at the right characters of the
 * original. A few code points change length when folded (e.g. `İ`); for
 * those strings the original is matched as-is rather than mis-highlighted.
 */
function foldable(text: string): string {
  const locale = text.toLocaleLowerCase();
  if (locale.length === text.length) return locale;
  const plain = text.toLowerCase();
  return plain.length === text.length ? plain : text;
}

export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const needle = foldable(query.trim());
  if (needle === '') return { score: 0, ranges: [] };
  const haystack = foldable(text);

  const at = haystack.indexOf(needle);
  if (at >= 0) {
    const score = 1_000 - at + (isWordStart(text, at) ? 200 : 0) + (needle.length === haystack.length ? 100 : 0);
    return { score, ranges: [[at, at + needle.length]] };
  }

  const compact = needle.replace(/\s+/g, '');
  const ranges: Array<[number, number]> = [];
  let score = 0;
  let from = 0;
  for (const char of compact) {
    const index = haystack.indexOf(char, from);
    if (index < 0) return null;
    const end = index + char.length;
    const last = ranges[ranges.length - 1];
    if (last && last[1] === index) {
      last[1] = end;
      score += 8;
    } else {
      ranges.push([index, end]);
      score -= Math.min(index - from, 10);
    }
    if (isWordStart(text, index)) score += 6;
    from = end;
  }
  return { score, ranges };
}
