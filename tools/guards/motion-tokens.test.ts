import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { catalogStyleSources, stripVarExpressions } from './source-scan.js';

// Isolate each `transition`/`animation`(-longhand) declaration first, then scan only
// inside it. Scoping this way (rather than scanning the whole file) is what keeps
// `linear-gradient(...)` and other unrelated properties out of RAW_EASING's reach —
// `\blinear\b` alone matches inside "linear-gradient" because the hyphen is a word
// boundary. It also fixes the under-reporting from a single non-overlapping match per
// file: each declaration is scanned independently, so every raw value in a
// comma-separated list is reported, not just the first.
const MOTION_DECL = /\b(?:transition|animation)(?:-[a-z-]+)?\s*:[^;{}]*/gi;
const RAW_DURATION = /\b\d+(?:\.\d+)?m?s\b/gi;
const RAW_EASING = /\b(?:cubic-bezier\(|steps\(|step-start|step-end|ease-in-out|ease-in|ease-out|ease|linear)\b/gi;

/**
 * Strip var() before scanning, for exactly the reason Task 5 does.
 *
 * `transition: background var(--aui-dur-fast, 140ms) var(--aui-ease-standard, ease);`
 * is the mandated pattern AND the literal line Task 12's generator emits. Scanning it
 * raw, RAW_DURATION matches through the fallback and reports "140ms" as a violation —
 * so the guard would reject its own generator's output. Verified before writing this.
 */
export function findMotionOffenders(src: string): string[] {
  const stripped = stripVarExpressions(src);
  const offenders: string[] = [];
  for (const decl of stripped.match(MOTION_DECL) ?? []) {
    for (const m of decl.matchAll(RAW_DURATION)) offenders.push(`raw duration "${m[0]}"`);
    for (const m of decl.matchAll(RAW_EASING)) offenders.push(`raw easing "${m[0]}"`);
  }
  return offenders;
}

describe('motion token guard', () => {
  it('component source uses no raw durations or easing functions', () => {
    const offenders: string[] = [];
    for (const file of catalogStyleSources()) {
      for (const o of findMotionOffenders(readFileSync(file, 'utf8'))) {
        offenders.push(`${file}: ${o}`);
      }
    }
    expect(offenders, `raw motion:\n${offenders.join('\n')}`).toEqual([]);
  });

  // The directory is empty until Plan 2, so string cases are what prove this guard
  // works in both directions. No fixture files: `rm` is deny-listed in this
  // environment and an earlier task left an undeletable scratch file behind.
  it.each([
    ['transition: background var(--aui-dur-fast, 140ms) var(--aui-ease-standard, ease);', false],
    ['animation: pulse var(--aui-dur-slow, 360ms) var(--aui-ease-entrance, ease) infinite;', false],
    ['transition: opacity var(--aui-dur-base, 220ms) var(--aui-ease-standard, cubic-bezier(0.2,0,0,1));', false],
    ['transition: opacity 200ms ease-in-out;', true],
    ['animation: spin 1.5s linear infinite;', true],
    ['transition: transform var(--aui-dur-fast, 140ms) ease-out;', true],
    // A gradient sits outside any transition/animation declaration — RAW_EASING's bare
    // `linear` must not reach into it just because "linear" is a substring of
    // "linear-gradient".
    ['background: linear-gradient(to right, var(--aui-color-primary, #3dd6d0), #060b14);', false],
    // Prose mentioning motion words, outside a motion declaration, is not a violation.
    ['/* eases into view, linear */ .x{}', false],
    ['content: "200ms linear";', false],
    ['transition-duration: var(--aui-dur-fast, 140ms);', false],
    // Bare `ease` is the fallback value in the mandated pattern itself, so it is the
    // single most likely raw easing anyone writes — it must be caught, not just the
    // longer `ease-in`/`ease-out`/`ease-in-out` keywords.
    ['transition: color var(--aui-dur-fast, 140ms) ease;', true],
    ['transition: opacity var(--aui-dur-base, 220ms) steps(4, end);', true],
  ])('classifies %j as violation=%s', (input, isViolation) => {
    expect(findMotionOffenders(input as string).length > 0).toBe(isViolation);
  });
});
