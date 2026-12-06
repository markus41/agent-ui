/**
 * Adopt the shared state design language across the whole component catalog.
 *
 * One mechanical change per component, applied by a script rather than by hand
 * so a reviewer can re-run it and get a byte-identical tree. It is idempotent:
 * every edit below tests for its own result first, so running it twice is the
 * same as running it once, and running it after a new component is scaffolded
 * adopts only that component.
 *
 * What it does, per component:
 *
 *  1. `static override styles = css`…`` becomes
 *     `static override styles = [stateStyles, css`…`]`, with the import added.
 *     `stateStyles` goes FIRST so anything the component wrote about its own
 *     state block still wins at equal specificity.
 *  2. Deletes the `.state-title` / `.state-detail` / `.state-action` /
 *     `.state[data-kind='error'] .state-title` rules from the component's own
 *     stylesheet, but ONLY where they are byte-for-byte one of the shared
 *     defaults below. A component that wrote its own variant (an
 *     `overflow-wrap`, an extra colour) keeps it — that rule is a decision,
 *     not a duplicate. The component's own whole-block rule — `.state { … }`
 *     or `.state:not(.state-notice) { … }` — is deleted TOO, padding and all,
 *     but only when EVERY declaration in it is one the shared
 *     `.state[data-kind]` rule now supersedes; see
 *     `SUPERSEDED_STATE_DECLARATIONS` for what that means and why a rule that
 *     says anything else survives whole.
 *  3. Rewrites a hand-rolled state block's three inner lines into a
 *     `this.renderStateBody(...)` call, so the twenty-seven components that own
 *     their own `<div class="state">` wrapper get the glyph, the skeleton, the
 *     live indicator and the action button without giving up the composition
 *     they needed the wrapper for.
 *  4. Adds `state-glyph` and `state-action` to the entry's declared `parts`,
 *     because `parts-contract.test.ts` asserts declared === emitted in both
 *     directions.
 *
 * Run: `node scripts/codemods/adopt-state-styles.mts [--check]`
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const COMPONENTS_DIR = join(REPO_ROOT, 'packages/core/src/components');

const STYLES_IMPORT = "import { stateStyles } from '../../state-styles.js';";

/**
 * The rules the base stylesheet now owns, in both formattings the catalog
 * uses. Byte-for-byte: anything not on this list is a component's own
 * decision about its own state block and is left alone.
 */
const SHARED_CSS_RULES = [
  '.state-title {\n  font-weight: var(--aui-weight-strong, 650);\n}\n',
  '.state-title { font-weight: var(--aui-weight-strong, 650); }\n',
  '.state-detail {\n  color: var(--aui-text-soft, #b9c5d2);\n  font-size: var(--aui-fs-caption, 14px);\n}\n',
  '.state-detail { color: var(--aui-text-soft, #b9c5d2); font-size: var(--aui-fs-caption, 14px); }\n',
  '.state-action {\n  color: var(--aui-color-primary-text, light-dark(#0d6f6a, #3dd6d0));\n  font-weight: var(--aui-weight-medium, 500);\n}\n',
  '.state-action { color: var(--aui-color-primary-text, light-dark(#0d6f6a, #3dd6d0)); font-weight: var(--aui-weight-medium, 500); }\n',
  ".state[data-kind='error'] .state-title {\n  color: var(--aui-color-danger, #ea8270);\n}\n",
  ".state[data-kind='error'] .state-title { color: var(--aui-color-danger, #ea8270); }\n",
];

/** Component files whose state block is not the shared shape; edited by hand. */
const HAND_HELD = new Set(['honest-state', 'stat-tile']);

function componentDirs() {
  return readdirSync(COMPONENTS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => existsSync(join(COMPONENTS_DIR, name, `${name}.ts`)))
    .sort();
}

/** Step 1 — put `stateStyles` in front of the component's own stylesheet. */
export function adoptStyles(source) {
  if (!source.includes('static override styles = css`${unsafeCSS(styles)}`;')) return source;
  let next = source.replace(
    'static override styles = css`${unsafeCSS(styles)}`;',
    'static override styles = [stateStyles, css`${unsafeCSS(styles)}`];',
  );
  if (!next.includes(STYLES_IMPORT)) {
    // Anchored on the SurfaceElement import, which every adopting component
    // already has, so the new line lands in a stable place rather than at
    // whatever the last import happens to be this week.
    const anchor = /^import .*from '\.\.\/\.\.\/surface-element\.js';$/m;
    next = anchor.test(next)
      ? next.replace(anchor, (line) => `${line}\n${STYLES_IMPORT}`)
      : next.replace(/^(import .*\n)(?![\s\S]*^import )/m, (block) => `${block}${STYLES_IMPORT}\n`);
  }
  return next;
}

/**
 * Declarations a whole-block `.state { … }` rule may carry and still be dead.
 *
 * `.state[data-kind]` is (0,2,0) and declares all five, so a `.state` rule
 * made only of these now decides nothing — the browser computes it and then
 * throws it away. Anything else (a `min-block-size` reservation, an
 * `align-items: center`, a border) is a decision the component made about its
 * own block, is NOT superseded, and keeps the whole rule.
 *
 * `.state:not(.state-notice)` counts as the same rule. Nine components write
 * the old default that way so it misses their notice chip, and at (0,2,0) it
 * TIES with `.state[data-kind]` and wins on order — the column layout the
 * shared sheet replaces would have quietly survived in exactly the nine
 * components that compose a notice, which is not a subtler kind of correct.
 *
 * `padding` is matched by PROPERTY rather than by value, and by prefix so that
 * `padding-block` counts with it, because every padding a component wrote for
 * its state block is superseded whatever it was and whichever axis it named.
 */
const SUPERSEDED_STATE_DECLARATIONS = [
  'display: flex',
  'flex-direction: column',
  'gap: var(--aui-space-2, 8px)',
  'color: var(--aui-text, #f7f9fc)',
];

function isDeadStateRule(body) {
  const declarations = body
    .split(';')
    .map((d) => d.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  if (declarations.length === 0) return false;
  return declarations.every(
    (d) => /^padding(-[a-z]+)*:/.test(d) || SUPERSEDED_STATE_DECLARATIONS.includes(d),
  );
}

/** Step 2 — drop the rules the shared stylesheet now owns. */
export function stripSharedStateCss(css) {
  let next = css;
  for (const rule of SHARED_CSS_RULES) {
    while (next.includes(rule)) next = next.replace(rule, '');
  }
  next = next.replace(
    /(?<=^|\n)\.state(?::not\(\.state-notice\))? \{([^}]*)\}\n/g,
    (whole, body) => (isDeadStateRule(body) ? '' : whole),
  );
  // Collapse the blank-line runs the deletions leave behind, and any trailing
  // blank block at the end of the file.
  return next.replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '\n');
}

/** Reads a `${ … }` expression starting at `open`, returning [expr, endIndex]. */
function readInterpolation(source, open) {
  let depth = 0;
  for (let i = open + 1; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return [source.slice(open + 2, i), i + 1];
    }
  }
  throw new Error('unbalanced ${ } in a state block');
}

/**
 * Turns one `${cond ? html`<span class="state-x">EXPR</span>` : nothing}` chunk
 * into the `cond ? EXPR : undefined` argument `renderStateBody` wants, or an
 * unconditional `<span class="state-x">EXPR</span>` into `EXPR`.
 */
function slotArgument(source, index, className) {
  const rest = source.slice(index).replace(/^\s*/, '');
  const skipped = source.length - index - rest.length;
  const marker = `class="${className}"`;

  if (rest.startsWith('<span')) {
    if (!rest.slice(0, rest.indexOf('>')).includes(marker)) return null;
    const open = rest.indexOf('>') + 1;
    const close = rest.indexOf('</span>', open);
    return { arg: unwrap(rest.slice(open, close)), end: index + skipped + close + '</span>'.length };
  }
  if (!rest.startsWith('${')) return null;
  const [expr, endInRest] = readInterpolation(rest, 0);
  if (!expr.includes(marker)) return null;

  const split = expr.indexOf('? html`');
  if (split === -1) return null;
  const condition = expr.slice(0, split).trim();
  const inner = expr.slice(split);
  const open = inner.indexOf(marker);
  const contentStart = inner.indexOf('>', open) + 1;
  const contentEnd = inner.lastIndexOf('</span>');
  const value = unwrap(inner.slice(contentStart, contentEnd));
  return { arg: `${condition} ? ${value} : undefined`, end: index + skipped + endInRest };
}

/** `${expr}` -> `expr`; anything else is returned untouched. */
function unwrap(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith('${') || !trimmed.endsWith('}')) return trimmed;
  return trimmed.slice(2, -1).trim();
}

/** The `data-kind=` value governing the block that starts before `index`. */
function kindExpression(source, index) {
  const before = source.lastIndexOf('data-kind=', index);
  if (before === -1) return null;
  const value = source.slice(before + 'data-kind='.length).trimStart();
  if (value.startsWith('${')) return readInterpolation(value, 0)[0].trim();
  const quote = value[0];
  if (quote !== '"' && quote !== "'") return null;
  return `'${value.slice(1, value.indexOf(quote, 1))}'`;
}

/**
 * Step 3 — hand-rolled inner block -> a `renderStateBody` call.
 *
 * Two call forms, one body. A `SurfaceElement` subclass calls the protected
 * method, which carries its `renderLoading()` override into the block; the
 * nine entries that extend `LitElement` directly call the exported function
 * with `this` as the host, which is the same body with the default silhouette.
 */
export function adoptStateBody(source) {
  const isSurface = source.includes('extends SurfaceElement');
  let next = source;
  for (;;) {
    const start = next.indexOf('<span class="state-title">');
    if (start === -1) break;
    const open = next.indexOf('>', start) + 1;
    const close = next.indexOf('</span>', open);
    if (close === -1) throw new Error('unterminated state-title span');
    const title = unwrap(next.slice(open, close));
    let cursor = close + '</span>'.length;

    const detail = slotArgument(next, cursor, 'state-detail');
    if (detail) cursor = detail.end;
    const action = slotArgument(next, cursor, 'state-action');
    if (action) cursor = action.end;

    const kind = kindExpression(next, start);
    if (kind === null) throw new Error('a state block with no data-kind to read');

    const args = isSurface ? [kind, title] : ['this', kind, title];
    if (detail || action) args.push(detail ? detail.arg : 'undefined');
    if (action) args.push(action.arg);
    const call = isSurface ? 'this.renderStateBody' : 'renderStateBody';
    next = `${next.slice(0, start)}\${${call}(\n${args.map((a) => `          ${a},`).join('\n')}\n        )}${next.slice(cursor)}`;
  }
  return isSurface ? next : withStateBodyImport(next);
}

/**
 * Step 3b — put the compact mark at the head of every state NOTICE.
 *
 * Fourteen components show a chip beside content they are keeping on screen
 * instead of replacing it with a state block. The chip carried words alone,
 * which is exactly the "streaming shows nothing moving" complaint in its
 * smallest form, so each gets `renderStateMark(kind)` as its first child.
 * Skipped where the notice already renders a full `renderStateBody`.
 */
export function adoptStateMark(source) {
  // Always the free function, even inside a `SurfaceElement` subclass: as a
  // method it would ride into all eighty bundles, and as a function it is
  // tree-shaken out of the seventy-one components that show no notice.
  const call = '${stateMark(';
  // An earlier revision of this codemod emitted a method call. Normalising it
  // here is what lets the script converge from that tree as well as from a
  // clean one, which is the whole point of keeping it re-runnable.
  let next = source.replaceAll('${this.renderStateMark(', call);
  let from = 0;
  let inserted = next !== source;
  for (;;) {
    const at = next.indexOf('class="state', from);
    if (at === -1) break;
    from = at + 1;
    const classValue = next.slice(at + 'class="'.length, next.indexOf('"', at + 'class="'.length));
    if (!/(^|\s)(state-notice|notice)(\s|$)/.test(classValue)) continue;

    const tagEnd = openingTagEnd(next, at);
    const kind = kindExpression(next, tagEnd);
    if (kind === null) continue;
    const following = next.slice(tagEnd + 1, tagEnd + 80);
    if (/renderStateBody|stateMark/.test(following)) continue;

    next = `${next.slice(0, tagEnd + 1)}${call}${kind})}${next.slice(tagEnd + 1)}`;
    inserted = true;
    from = tagEnd + 1;
  }
  return inserted ? withStateBodyImport(next, 'stateMark') : next;
}

/** Index of the `>` closing the opening tag that `class="…"` sits inside. */
function openingTagEnd(source, classAt) {
  let depth = 0;
  for (let i = classAt; i < source.length; i++) {
    if (source[i] === '$' && source[i + 1] === '{') depth++;
    else if (source[i] === '}' && depth > 0) depth--;
    else if (source[i] === '>' && depth === 0) return i;
  }
  throw new Error('unterminated opening tag around a state notice');
}

/** Adds one named export to (or beside) the surface-element import. */
function withStateBodyImport(source, name = 'renderStateBody') {
  if (new RegExp(`import \\{[^}]*\\b${name}\\b`).test(source)) return source;
  const existing = /^import \{([^}]*)\} from '\.\.\/\.\.\/surface-element\.js';$/m;
  if (existing.test(source)) {
    return source.replace(
      existing,
      (_whole, inner) => `import { ${name},${inner}} from '../../surface-element.js';`,
    );
  }
  return source.replace(
    /^(import .*\n)(?![\s\S]*^import )/m,
    (block) => `${block}import { ${name} } from '../../surface-element.js';\n`,
  );
}

/**
 * Whether this component actually renders a state BODY.
 *
 * Not every `part="state"` is a state block with words in it: `aui-spacer`
 * emits an empty hidden one on purpose, because a spacer has nothing to say.
 * `parts-contract.test.ts` asserts declared === emitted in both directions, so
 * declaring the two new parts there would break it — hence a source fact
 * rather than a blanket add.
 */
function rendersStateBody(source) {
  if (source.includes('renderStateBody(')) return true;
  if (source.includes('renderStateBlock(')) return true;
  return source.includes('extends SurfaceElement') && !/\boverride render\(\)/.test(source);
}

/**
 * Step 4 — declare the two parts the shared block emits, and undeclare them
 * where it does not. Both directions, so the script converges from any state.
 */
export function addParts(source) {
  const wanted = rendersStateBody(source);
  return source.replace(/parts: \[([^\]]*)\]/g, (whole, inner) => {
    const declared = inner
      .split(',')
      .map((token) => token.trim())
      .filter(Boolean);
    if (!declared.includes("'state'")) return whole;
    const next = declared.filter((part) => part !== "'state-glyph'" && part !== "'state-action'");
    if (wanted) next.push("'state-glyph'", "'state-action'");
    return `parts: [${next.join(', ')}]`;
  });
}

function main() {
  const check = process.argv.includes('--check');
  const changed = [];
  for (const name of componentDirs()) {
    const tsPath = join(COMPONENTS_DIR, name, `${name}.ts`);
    const cssPath = join(COMPONENTS_DIR, name, `${name}.css`);

    const before = readFileSync(tsPath, 'utf8');
    let after = adoptStyles(before);
    if (!HAND_HELD.has(name)) after = adoptStateBody(after);
    after = adoptStateMark(after);
    after = addParts(after);
    if (after !== before) {
      changed.push(tsPath);
      if (!check) writeFileSync(tsPath, after);
    }

    if (existsSync(cssPath)) {
      const cssBefore = readFileSync(cssPath, 'utf8');
      const cssAfter = stripSharedStateCss(cssBefore);
      if (cssAfter !== cssBefore) {
        changed.push(cssPath);
        if (!check) writeFileSync(cssPath, cssAfter);
      }
    }
  }
  const verb = check ? 'would change' : 'changed';
  console.log(`${verb} ${changed.length} file(s)`);
  if (check && changed.length > 0) {
    for (const file of changed) console.log(`  ${file.slice(REPO_ROOT.length + 1)}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
