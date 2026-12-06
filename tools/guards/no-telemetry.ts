/**
 * Enforces U-038: the packages make no network requests at runtime and
 * collect no telemetry. This is not a CSP-only guarantee (widget-csp.test.ts
 * covers the embedded build's transport policy) -- controlled and
 * declarative mode ship no iframe/CSP boundary at all, so the only thing
 * that keeps them silent is that no component or adapter ever reaches for a
 * network primitive in the first place. This guard makes that a fact of the
 * source, not a convention someone has to remember.
 *
 * Deliberately string-matched, not import-based: `fetch(` and friends are
 * globals, not imports, so a leak is a call site, not a module specifier.
 *
 * `NETWORK_CALL_ALLOWLIST` is the escape hatch for a legitimate use (e.g. a
 * transport-neutral *type* referencing one of these names without ever
 * calling it) -- empty today because no such use exists. Add an entry only
 * with a one-line reason; a bare suppression defeats the guard's purpose.
 */

export interface NetworkCallAllowEntry {
  /** Repo-relative path, POSIX or Windows separators. */
  readonly path: string;
  /** One of NETWORK_TOKENS' `label`s. */
  readonly token: string;
  /** Why this call site is not a runtime network request. */
  readonly reason: string;
}

/**
 * Network-capable call sites U-038 forbids in package source. `pattern` is
 * matched against raw file text; `label` is what a finding names.
 */
export const NETWORK_TOKENS: ReadonlyArray<{ readonly label: string; readonly pattern: RegExp }> = [
  { label: 'fetch(', pattern: /\bfetch\s*\(/ },
  { label: 'XMLHttpRequest', pattern: /\bXMLHttpRequest\b/ },
  { label: 'navigator.sendBeacon', pattern: /\bnavigator\s*\.\s*sendBeacon\s*\(/ },
  { label: 'new WebSocket(', pattern: /\bnew\s+WebSocket\s*\(/ },
  { label: 'EventSource(', pattern: /\bnew\s+EventSource\s*\(|\bEventSource\s*\(/ },
  // An `Image()` beacon is two statements, not one call: the constructor,
  // then a `.src =` assignment that actually fires the request. `new Image(`
  // alone (e.g. building an <img> for local, src-less use) is not a leak on
  // its own, so this only flags the pair together within one file.
  { label: 'new Image( with a later .src assignment', pattern: /new\s+Image\s*\([^)]*\)[\s\S]{0,400}?\.\s*src\s*=/ },
];

function normalise(path: string): string {
  return path.replace(/\\/g, '/');
}

function isAllowed(
  path: string,
  label: string,
  allowlist: readonly NetworkCallAllowEntry[],
): boolean {
  const p = normalise(path);
  return allowlist.some((entry) => normalise(entry.path) === p && entry.token === label);
}

export function findNetworkCalls(
  files: readonly string[],
  read: (path: string) => string,
  allowlist: readonly NetworkCallAllowEntry[] = [],
): string[] {
  const findings: string[] = [];
  for (const file of files) {
    if (file.endsWith('.test.ts') || file.endsWith('.integration.test.ts')) continue;
    const src = read(file);
    for (const { label, pattern } of NETWORK_TOKENS) {
      if (pattern.test(src) && !isAllowed(file, label, allowlist)) {
        findings.push(`${file}: contains ${label} — U-038 forbids runtime network calls in package source`);
      }
    }
  }
  return findings;
}
