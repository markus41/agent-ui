import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PACKAGES, REPO_ROOT } from './package-config.mts';

/**
 * Package import boundary guard.
 *
 * The five published packages form a one-way dependency direction
 * (see docs/contributing/gates.md, npm publish order):
 *
 *   tokens, mcp-apps, ag-ui   leaves — import no other agent-ui package
 *   core                      may import tokens and mcp-apps only
 *   a2ui                      may import core only
 *
 * This guard enforces that direction over the `src/` tree of every package
 * (`packages/<name>/src`, all `.ts` and `.tsx` files):
 * - `@ahling_dev/agent-ui-...` specifiers are checked against BOUNDARY_MATRIX.
 * - Relative specifiers that resolve into another package directory are
 *   checked the same way, so the direction cannot be bypassed by path.
 *
 * Static check (no type resolution): it reads import/export specifier
 * text. Adding a new edge means a new manifest dependency and a reviewed
 * BOUNDARY_MATRIX change in the same PR.
 */

export interface BoundaryPackage {
  directory: string;
  name: string;
}

export interface BoundaryViolation {
  /** Path relative to the checked root. */
  file: string;
  line: number;
  specifier: string;
  fromPackage: string;
  toPackage: string;
}

export interface BoundaryCheckResult {
  violations: BoundaryViolation[];
  filesScanned: number;
  crossPackageImports: number;
}

/**
 * Deny-by-default import matrix, keyed by package name. A missing entry
 * allows no cross-package imports at all.
 */
export const BOUNDARY_MATRIX: Record<string, string[]> = {
  '@ahling_dev/agent-ui-tokens': [],
  '@ahling_dev/agent-ui-mcp-apps': [],
  '@ahling_dev/agent-ui-ag-ui': [],
  '@ahling_dev/agent-ui-core': [
    '@ahling_dev/agent-ui-tokens',
    '@ahling_dev/agent-ui-mcp-apps',
  ],
  '@ahling_dev/agent-ui-a2ui': ['@ahling_dev/agent-ui-core'],
};

const PACKAGE_PREFIX = '@ahling_dev/agent-ui-';

/** Map an import specifier to the agent-ui package it names, or null. */
export function packageForSpecifier(specifier: string): string | null {
  if (!specifier.startsWith(PACKAGE_PREFIX)) return null;
  const name = PACKAGE_PREFIX + specifier.slice(PACKAGE_PREFIX.length).split('/')[0];
  return name.startsWith(PACKAGE_PREFIX) && name !== PACKAGE_PREFIX ? name : null;
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text[i] === '\n') line += 1;
  return line;
}

const SPECIFIER_PATTERNS: Array<{ re: RegExp; group: 1 | 2 }> = [
  // import { a } from 'x' / import type ... / export ... from 'x' (multi-line safe)
  { re: /(?:^|[\n;])\s*(?:import|export)[^;]*?from\s+['"]([^'"]+)['"]/g, group: 1 },
  // side-effect import 'x'
  { re: /(?:^|[\n;])\s*import\s+['"]([^'"]+)['"]/g, group: 1 },
  // dynamic import('x')
  { re: /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g, group: 1 },
];

function specifiersIn(text: string): Array<{ specifier: string; line: number }> {
  const found: Array<{ specifier: string; line: number }> = [];
  for (const { re, group } of SPECIFIER_PATTERNS) {
    re.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      found.push({ specifier: match[group] as string, line: lineAt(text, match.index) });
    }
  }
  return found;
}

async function collectFiles(directory: string, out: string[]): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      await collectFiles(full, out);
    } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))) {
      out.push(full);
    }
  }
}

/** Which scanned package's directory does an absolute path land in? */
function packageDirectoryOf(absolute: string, root: string, packages: BoundaryPackage[]): string | null {
  for (const { directory } of packages) {
    const base = resolve(root, directory);
    if (absolute === base || absolute.startsWith(base + sep)) return base;
  }
  return null;
}

export async function checkPackageBoundaries(
  root: string = REPO_ROOT,
  packages: BoundaryPackage[] = PACKAGES,
): Promise<BoundaryCheckResult> {
  const violations: BoundaryViolation[] = [];
  let filesScanned = 0;
  let crossPackageImports = 0;

  for (const { directory, name } of packages) {
    const src = join(root, directory, 'src');
    const files: string[] = [];
    try {
      await collectFiles(src, files);
    } catch {
      continue; // package has no src/ yet
    }
    for (const file of files) {
      filesScanned += 1;
      const text = await readFile(file, 'utf8');
      for (const { specifier, line } of specifiersIn(text)) {
        let target: string | null = null;
        if (specifier.startsWith(PACKAGE_PREFIX)) {
          target = packageForSpecifier(specifier);
        } else if (specifier.startsWith('./') || specifier.startsWith('../')) {
          const resolved = resolve(dirname(file), specifier);
          const base = packageDirectoryOf(resolved, root, packages);
          if (base !== null && base !== resolve(root, directory)) {
            target = packages.find(({ directory: d }) => resolve(root, d) === base)?.name ?? null;
          }
        }
        if (target === null || target === name) continue;
        crossPackageImports += 1;
        const allowed = BOUNDARY_MATRIX[name] ?? [];
        if (!allowed.includes(target)) {
          violations.push({
            file: file.slice(root.length + sep.length).split(sep).join('/'),
            line,
            specifier,
            fromPackage: name,
            toPackage: target,
          });
        }
      }
    }
  }

  return { violations, filesScanned, crossPackageImports };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const result = await checkPackageBoundaries();
  if (result.violations.length > 0) {
    for (const v of result.violations) {
      const allowed = (BOUNDARY_MATRIX[v.fromPackage] ?? []).join(', ') || 'none (leaf package)';
      console.error(`package boundary violation: ${v.file}:${v.line} imports '${v.specifier}'`);
      console.error(`  ${v.fromPackage} may import only: ${allowed}`);
    }
    console.error(
      `\n${result.violations.length} violation(s) in ${result.filesScanned} files. ` +
        'One-way direction: tokens, mcp-apps, ag-ui are leaves; core -> tokens, mcp-apps; a2ui -> core.',
    );
    process.exit(1);
  }
  console.log(
    `PACKAGE-BOUNDARIES-OK files=${result.filesScanned} crossPackageImports=${result.crossPackageImports}`,
  );
}
