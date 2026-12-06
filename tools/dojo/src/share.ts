/**
 * Share links: the whole dojo state in one URL fragment.
 *
 * The encoding is `docs-site/client/runtime.ts:782-801`'s, deliberately
 * unchanged — base64url over UTF-8 JSON, in the fragment so it never reaches a
 * server. Audit C item 7 asks for that mechanism extended from "one component's
 * props" to "component + props + stage + the active tab's payload", which is
 * what `DojoShareState` below carries.
 *
 * The fragment key is `dojo=` rather than the docs site's `play=`: the two
 * surfaces encode different states, and a link that silently half-restores is
 * worse than one that plainly does not apply.
 */

/** The fragment key the dojo reads and writes. */
export const SHARE_KEY = 'dojo';

/** Everything a link has to carry to reproduce what is on screen. */
export type DojoShareState = {
  readonly tab: string;
  readonly stage: unknown;
  readonly simulation: unknown;
  readonly scenarioId?: string;
  readonly payload?: unknown;
};

/**
 * Bound on an encoded state.
 *
 * Browsers and proxies disagree about how long a URL may be, and an A2UI
 * payload is user-typed text with no natural ceiling. Past this, the link is
 * refused with a reason rather than silently truncated into an unparseable
 * fragment.
 */
export const MAX_SHARE_CHARACTERS = 60_000;

export function encodeShareState(value: DojoShareState): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeShareState(text: string): DojoShareState | null {
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    return {
      tab: typeof record['tab'] === 'string' ? record['tab'] : '',
      stage: record['stage'],
      simulation: record['simulation'],
      ...(typeof record['scenarioId'] === 'string' ? { scenarioId: record['scenarioId'] } : {}),
      ...(Object.hasOwn(record, 'payload') ? { payload: record['payload'] } : {}),
    };
  } catch {
    return null;
  }
}

/** The state a fragment carries, or null when it carries none this page can read. */
export function shareStateFromHash(hash: string): DojoShareState | null {
  const match = new RegExp(`(?:^|[#&])${SHARE_KEY}=([A-Za-z0-9_-]+)`).exec(hash);
  return match?.[1] === undefined ? null : decodeShareState(match[1]);
}

/**
 * The fragment for a state, or a reason it has none.
 *
 * Returns the refusal rather than throwing, because the caller's job is to put
 * the reason on screen: "this payload is too large to put in a link, export it
 * as a fixture instead" is a usable sentence; a thrown error is not.
 */
export function shareFragment(
  value: DojoShareState,
): { readonly ok: true; readonly fragment: string } | { readonly ok: false; readonly reason: string } {
  const encoded = encodeShareState(value);
  if (encoded.length > MAX_SHARE_CHARACTERS) {
    return {
      ok: false,
      reason:
        `This state encodes to ${encoded.length} characters, past the ${MAX_SHARE_CHARACTERS}-character ` +
        'link limit. Export it as a fixture file instead.',
    };
  }
  return { ok: true, fragment: `#${SHARE_KEY}=${encoded}` };
}
