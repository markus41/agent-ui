import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { AUI_TOKENS } from '@ahling_dev/agent-ui-tokens';
import { catalogStyleSources, stripVarExpressions } from './source-scan.js';

const componentFiles = catalogStyleSources();

/**
 * A numeric character reference is not a colour.
 *
 * The midline-ellipsis entity a row menu draws matches the hex-colour shape
 * exactly, so this guard reported a "raw colour" of #8943 in a file whose
 * every colour comes from a token. The ampersand lookbehind separates the
 * two: a colour literal is never preceded by one, an entity always is. Found
 * 2026-08-19 by members-table, which is simply the first component that
 * needed an entity; nothing about it was special.
 */
const RAW_COLOUR = /((?<!&)#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\()/gi;
const VAR_USE = /var\(\s*(--[a-z0-9-]+)\s*(,)?/gi;

/**
 * Raw-colour offenders in `src`, ignoring colours that appear as the literal
 * fallback of a var() call — that fallback is mandated by P3
 * (`var(--aui-text, #f7f9fc)`), not a violation. See stripVarExpressions.
 */
export function findRawColourOffenders(src: string): string[] {
  // Comments are prose, not declarations. A measured value quoted in the
  // comment that EXPLAINS a fix -- "#a84516 on the brand-forward ground is
  // 4.41:1" -- is documentation, and flagging it teaches people to delete the
  // explanation rather than fix the code. Fourth guard today caught reading
  // prose as code; strip first, match second.
  const code = stripComments(src);
  return [...stripVarExpressions(code).matchAll(RAW_COLOUR)].map((m) => m[0]);
}

/** Block comments, which is the only comment form these stylesheets use. */
export function stripComments(src: string): string {
  // Block comments only. CSS has no line-comment form, and the TS sources
  // scanned here keep their colour documentation in /* */ blocks, so this is
  // the whole surface that matters.
  return src.replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('token coverage guard', () => {
  it('component source contains no raw colour values', () => {
    const offenders: string[] = [];
    for (const file of componentFiles) {
      const src = readFileSync(file, 'utf8');
      for (const colour of findRawColourOffenders(src)) {
        offenders.push(`${file}: ${colour}`);
      }
    }
    expect(offenders, `raw colours found:\n${offenders.join('\n')}`).toEqual([]);
  });

  it('every var() names a declared token and carries a literal fallback', () => {
    const offenders: string[] = [];
    for (const file of componentFiles) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(VAR_USE)) {
        const [, name, comma] = m;
        if (!(AUI_TOKENS as readonly string[]).includes(name!)) {
          offenders.push(`${file}: ${name} is not in the contract`);
        }
        if (!comma) {
          offenders.push(`${file}: ${name} has no literal fallback`);
        }
      }
    }
    expect(offenders, `token misuse:\n${offenders.join('\n')}`).toEqual([]);
  });

  it('scans an empty component set without erroring', () => {
    expect(Array.isArray(componentFiles)).toBe(true);
  });
});

describe('findRawColourOffenders (string inputs)', () => {
  it.each([
    ['a mandated literal fallback', '.x{color:var(--aui-text, #f7f9fc);}'],
    ['a nested var() fallback', '.x{color:var(--aui-a, var(--aui-b, #0b1521));}'],
    ['parens inside an rgba fallback', '.x{border-color:var(--aui-line-subtle, rgba(255,255,255,.09));}'],
    ['a fallback inside calc()', '.x{padding:calc(var(--aui-space-4, 16px) * 2);}'],
  ])('reports no violation for %s', (_label, src) => {
    expect(findRawColourOffenders(src)).toEqual([]);
  });

  it.each([
    ['a bare hex colour', '.x{color:#ff0000;}', '#ff0000'],
    // The false positive that prompted the lookbehind, pinned in BOTH
    // directions: an entity is ignored, and an entity sitting beside a real
    // colour must not hide it. A guard that reads an entity as a colour
    // teaches people to avoid entities, not to use tokens.
    ['an entity beside a real colour still reports the colour', '&#8943; .x{color:#ff0000;}', '#ff0000'],
    ['a bare rgba() colour', '.x{color:rgba(0,0,0,.5);}', 'rgba('],
    ['a bare oklch() colour', '.x{color:oklch(0.7 0.15 200);}', 'oklch('],
    ['a bare hsl() colour', '.x{color:hsl(200 50% 50%);}', 'hsl('],
  ])('flags %s', (_label, src, expected) => {
    expect(findRawColourOffenders(src)).toEqual([expected]);
  });

  it('flags a real violation sitting beside a legitimate fallback', () => {
    const src = '.x{color:var(--aui-text, #f7f9fc); background:#ff0000;}';
    expect(findRawColourOffenders(src)).toEqual(['#ff0000']);
  });
});

describe('VAR_USE fallback check (string inputs) — confirms it is not fooled by nesting or raw colours', () => {
  function tokenFallbacks(src: string): { name: string; hasFallback: boolean }[] {
    return [...src.matchAll(VAR_USE)].map((m) => ({ name: m[1]!, hasFallback: Boolean(m[2]) }));
  }

  it('reports a fallback for every var(), including the outer call of a nested fallback', () => {
    const src = '.x{color:var(--aui-a, var(--aui-b, #0b1521));}';
    expect(tokenFallbacks(src)).toEqual([
      { name: '--aui-a', hasFallback: true },
      { name: '--aui-b', hasFallback: true },
    ]);
  });

  it('reports a fallback when the fallback itself contains parens (rgba)', () => {
    const src = '.x{border-color:var(--aui-line-subtle, rgba(255,255,255,.09));}';
    expect(tokenFallbacks(src)).toEqual([{ name: '--aui-line-subtle', hasFallback: true }]);
  });

  it('reports no fallback when var() truly has none', () => {
    const src = '.x{color:var(--aui-text);}';
    expect(tokenFallbacks(src)).toEqual([{ name: '--aui-text', hasFallback: false }]);
  });
});
