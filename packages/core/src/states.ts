/**
 * The five designed states, plus the implicit ready state.
 *
 * These are mandatory because the interval between asking and answering is
 * most of an agent interaction, and it is where agent UIs are consistently
 * worst. A component that ships without them is not finished.
 */

export const SURFACE_STATES = [
  'loading',
  'streaming',
  'empty',
  'error',
  'offline',
  'ready',
] as const;

export type SurfaceState = (typeof SURFACE_STATES)[number];

export const REQUIRED_STATES: readonly SurfaceState[] = [
  'loading',
  'streaming',
  'empty',
  'error',
  'offline',
];

export type StateCopy = {
  readonly title: string;
  readonly detail?: string;
  readonly action?: string;
};

const APOLOGY = /\b(sorry|apolog(y|ies|ise|ize)|oops|whoops|unfortunately)\b/i;
// "failed" alone (as the whole title, give or take a trailing period) is
// vague; "Upload failed" or "Payment failed" names exactly what failed and
// must be accepted. Anchoring to the full title — rather than a \b word
// match — is what tells those apart.
const VAGUE = /\b(an error occurred|something went wrong|unknown error)\b|^failed\.?$/i;

/**
 * Enforces the voice rules on state copy. Errors say what happened and what to
 * do; they never apologise and are never vague. Empty states invite an action.
 */
export function assertStateCopy(copy: Record<string, StateCopy>): void {
  for (const [state, entry] of Object.entries(copy)) {
    const text = `${entry.title} ${entry.detail ?? ''}`;

    if (APOLOGY.test(text)) {
      throw new Error(
        `State "${state}" apologises. State what happened and what to do instead.`,
      );
    }
    if (state === 'error') {
      if (VAGUE.test(entry.title)) {
        throw new Error(
          `State "error" is vague ("${entry.title}"). Name what failed.`,
        );
      }
    }
    if (state === 'empty' && !entry.action) {
      throw new Error(
        `State "empty" needs an action. An empty screen is an invitation, not a void.`,
      );
    }
  }
}
