/**
 * Single source of truth for the site's own canonical origin.
 *
 * Every machine surface this build emits (llms.txt, llms-full.txt,
 * sitemap.xml, robots.txt, search-index.json, catalog/machine/*, every
 * component's .md twin, and the program pages' generated links) builds its
 * absolute URLs from this value, so fixing the origin here fixes every
 * surface at once. Previously each of the two builders (docs-site/build.mts
 * and docs-site/program/lib/site-map.mts) hardcoded its own copy of the old
 * GitHub Pages host, so every machine surface -- and the prose on
 * reference/readme.html -- pointed anonymous crawlers and agents at a
 * different domain than the one actually serving the page. See A-P0#1 /
 * B-P0#3 in C:/Dev/sandbox/agent-ui-program/site-audit/{A-visual-ia,B}.md.
 *
 * Resolution order:
 *   1. `SITE_URL` env var -- an explicit override. Set this on a preview
 *      build that wants to self-describe a different origin than Vercel's
 *      own deployment URL (or when building outside Vercel entirely).
 *   2. `VERCEL_ENV=production` -- the stable production alias
 *      (`VERCEL_PROJECT_PRODUCTION_URL`, no protocol), so the production
 *      deployment always claims its real, durable domain rather than the
 *      per-deployment URL Vercel also assigns it.
 *   3. Any other Vercel deployment (preview/development) -- that
 *      deployment's own unique URL (`VERCEL_URL`), so a preview build
 *      self-describes its own origin instead of falsely claiming to be
 *      production.
 *   4. Local build, or CI without Vercel env vars (e.g. the GitHub Pages
 *      workflow) -- the known production origin, so `pnpm docs:site` run by
 *      hand still produces a working, non-empty canonical URL.
 *
 * `scripts/vercel-build.mjs` runs `pnpm docs:site` (this module's consumers)
 * as the Vercel `buildCommand`, so `VERCEL_URL` / `VERCEL_ENV` /
 * `VERCEL_PROJECT_PRODUCTION_URL` are already present in that environment --
 * see https://vercel.com/docs/environment-variables/system-environment-variables.
 */

const FALLBACK_SITE_URL = 'http://localhost:4173';

function stripTrailingSlash(url) {
  return url.replace(/\/+$/, '');
}

export function resolveSiteUrl(env = process.env) {
  const explicit = env.SITE_URL?.trim();
  if (explicit) return stripTrailingSlash(explicit);

  if (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return stripTrailingSlash(`https://${env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }
  if (env.VERCEL_URL) {
    return stripTrailingSlash(`https://${env.VERCEL_URL}`);
  }
  return FALLBACK_SITE_URL;
}

export const SITE_URL = resolveSiteUrl();
