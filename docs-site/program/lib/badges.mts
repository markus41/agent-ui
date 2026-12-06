/**
 * Status badges the README can show for a private repository.
 *
 * GitHub's own workflow badges need a session to render, so on a private
 * repository they appear broken to anyone reading through the mobile app or
 * an image proxy. The site is public, so the program build writes one small
 * JSON per workflow in the shields.io endpoint schema, and the README embeds
 * `https://img.shields.io/endpoint?url=<site>/badges/<name>.json`.
 *
 * The conclusions come from the Actions API and are only fetched inside a
 * GitHub Actions run (GITHUB_ACTIONS=true, with the run's token); anywhere
 * else the build writes a deterministic "unknown" so local builds and the
 * site tests stay byte-for-byte reproducible.
 */

const OWNER = 'markus41';
const REPO = 'agent-ui-kit';

export const BADGES = [
  { name: 'gate', label: 'gate', workflow: 'gate.yml', branch: 'main' },
  { name: 'packages', label: 'packages', workflow: 'ci.yml', branch: 'main' },
  { name: 'pages', label: 'pages', workflow: 'pages.yml', branch: 'main' },
  { name: 'publish', label: 'publish', workflow: 'publish-packages.yml' },
  { name: 'visibility-audit', label: 'visibility audit', workflow: 'package-visibility-audit.yml' },
];

const COLOURS = { success: 'brightgreen', failure: 'red', cancelled: 'lightgrey', timed_out: 'orange', action_required: 'orange', neutral: 'lightgrey', skipped: 'lightgrey' };

function badge(label, message, color) {
  return { schemaVersion: 1, label, message, color, namedLogo: 'githubactions', logoColor: 'white' };
}

async function latestConclusion(token, entry) {
  const query = new URLSearchParams({ status: 'completed', per_page: '1', ...(entry.branch ? { branch: entry.branch } : {}) });
  const response = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/actions/workflows/${entry.workflow}/runs?${query}`, {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!response.ok) return { message: 'unknown', color: 'lightgrey' };
  const body = await response.json();
  const run = body.workflow_runs?.[0];
  if (!run) return { message: 'never run', color: 'lightgrey' };
  const conclusion = run.conclusion ?? 'unknown';
  const message = conclusion === 'success' ? 'passing' : conclusion === 'failure' ? 'failing' : conclusion.replace('_', ' ');
  return { message, color: COLOURS[conclusion] ?? 'lightgrey' };
}

/** @returns {Promise<Array<{ name: string, json: object }>>} */
export async function buildBadges(env = process.env) {
  const live = env.GITHUB_ACTIONS === 'true' && env.GITHUB_TOKEN;
  const out = [];
  for (const entry of BADGES) {
    let status = { message: 'unknown', color: 'lightgrey' };
    if (live) {
      try { status = await latestConclusion(env.GITHUB_TOKEN, entry); } catch { /* keep unknown */ }
    }
    out.push({ name: entry.name, json: badge(entry.label, status.message, status.color) });
  }
  return out;
}
