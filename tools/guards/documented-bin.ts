import { readFileSync, readdirSync } from 'node:fs';
import { relative } from 'node:path';

import { REPO_ROOT, collectFiles } from './source-scan.js';

/**
 * Every executable this repository documents but does NOT publish under its own
 * name, mapped to the package that actually declares it.
 *
 * `npx <name>` resolves `node_modules/.bin/<name>` first and, on a miss, fetches
 * a registry package called literally `<name>`. None of these names is a
 * package, so a documented invocation that omits `-p <package>` only works from
 * inside a project that already installed the package — and on any other
 * machine it 404s, or resolves to whatever unrelated package holds that name on
 * the public registry. Docs are the onboarding path for these bins, so the
 * package name is not optional in them.
 */
export const DOCUMENTED_BINS: ReadonlyMap<string, string> = new Map([
  ['agent-ui-kit-catalog-mcp', '@ahling_dev/agent-ui-core'],
]);

export interface UnresolvableBinInvocation {
  readonly file: string;
  readonly bin: string;
  readonly owner: string;
  readonly invocation: string;
}

/**
 * Find documented invocations of a bin that never name the package declaring it.
 *
 * Two shapes carry an invocation, and only these two: a shell command line
 * (`npx … <bin>`) and an MCP host's launch config (`"args": [ … "<bin>" ]`,
 * whose `"command"` is `npx`). A bare mention of the bin in prose is not an
 * invocation and is left alone.
 */
export function findUnresolvableBinInvocations(
  text: string,
  file: string,
  bins: ReadonlyMap<string, string> = DOCUMENTED_BINS,
): UnresolvableBinInvocation[] {
  const found: UnresolvableBinInvocation[] = [];
  for (const [bin, owner] of bins) {
    const escaped = bin.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Shell form: npx, its flags, then the bin — all on one line, and unquoted,
    // so a JSON launch config on one line is left to the `args` pass below
    // rather than reported twice.
    for (const match of text.matchAll(new RegExp(`\\bnpx\\b([^\\n\`"]*?)\\b${escaped}\\b`, 'g'))) {
      if (!match[1]!.includes(owner)) {
        found.push({ file, bin, owner, invocation: match[0].trim() });
      }
    }
    // Launch-config form: the bin as an element of an "args" array.
    for (const match of text.matchAll(/"args"\s*:\s*\[([^\]]*)\]/g)) {
      const args = match[1]!;
      if (args.includes(`"${bin}"`) && !args.includes(`"${owner}"`)) {
        found.push({ file, bin, owner, invocation: match[0].replaceAll(/\s+/g, ' ').trim() });
      }
    }
  }
  return found;
}

/** Every Markdown file a consumer or an agent reads, repo-relative. */
export function documentationFiles(): string[] {
  const files = new Set<string>();
  for (const dir of ['docs', 'packages']) {
    for (const absolute of collectFiles(dir, ['.md'])) {
      files.add(relative(REPO_ROOT, absolute).replaceAll('\\', '/'));
    }
  }
  for (const entry of readdirSync(REPO_ROOT)) {
    if (entry.endsWith('.md')) files.add(entry);
  }
  return [...files].sort();
}

/** Scan the real documentation tree. */
export function scanDocumentedBins(): UnresolvableBinInvocation[] {
  return documentationFiles().flatMap((file) =>
    findUnresolvableBinInvocations(readFileSync(`${REPO_ROOT}/${file}`, 'utf8'), file),
  );
}
