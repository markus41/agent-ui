/**
 * Integration proof for `validate_a2ui_payload`'s DEFAULT (real, non-injected)
 * loader.
 *
 * `packages/core` never depends on `packages/a2ui` — that dependency runs the
 * other way (`packages/a2ui` depends on `packages/core`) — so inside THIS
 * monorepo, `@ahling_dev/agent-ui-a2ui` is never resolvable from
 * `packages/core`'s own module graph, on purpose: Node resolves a dynamic
 * `import()` relative to the REAL path of the file that calls it
 * (`packages/core/dist/mcp-server/validation.js`), not relative to whatever
 * script happens to be calling in from outside, so running this from `tools/`
 * — which DOES have `@ahling_dev/agent-ui-a2ui` as a workspace dependency —
 * would not by itself change what `validation.js` can see.
 *
 * A real consumer that installs both `@ahling_dev/agent-ui-core` and
 * `@ahling_dev/agent-ui-a2ui` gets them side by side under ONE `node_modules/`,
 * which is exactly what makes the dynamic import resolve there. This script
 * reproduces that physical layout — copying (never symlinking: a symlink
 * keeps resolving from the monorepo's real path, which is the failure this
 * test exists to route around) both packages' built `dist/` plus their
 * `package.json` into a scratch `node_modules/@ahling_dev/` — then drives the
 * copy exactly as a consumer's own code would.
 *
 * `pnpm verify:packages` (scripts/verify-packages.mts) exercises this same
 * loader as an automated regression check, reusing the consumer-shaped
 * `node_modules` it already builds from packed tarballs rather than
 * reconstructing one — so a broken resolution here now fails the gate. This
 * script stays as the fuller, narrated, standalone reproduction: run it with
 * `pnpm build:packages && npx tsx tools/mcp-server-a2ui-integration.ts`.
 */
import { cp, mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO_ROOT = join(import.meta.dirname, '..');

interface McpServerModule {
  readonly validateA2uiPayload: (args: {
    readonly payload: unknown;
  }) => Promise<{ readonly ok: boolean; readonly payload?: Record<string, unknown>; readonly message?: string }>;
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`mcp-server-a2ui-integration: ${message}`);
}

async function main(): Promise<void> {
  const scratch = await mkdtemp(join(tmpdir(), 'mcp-server-a2ui-'));
  try {
    const scopeDir = join(scratch, 'node_modules', '@ahling_dev');
    await mkdir(scopeDir, { recursive: true });
    for (const [pkgDir, moduleName] of [
      ['packages/core', 'agent-ui-core'],
      ['packages/a2ui', 'agent-ui-a2ui'],
      ['packages/tokens', 'agent-ui-tokens'],
      ['packages/mcp-apps', 'agent-ui-mcp-apps'],
    ] as const) {
      const dest = join(scopeDir, moduleName);
      await mkdir(dest, { recursive: true });
      await cp(join(REPO_ROOT, pkgDir, 'dist'), join(dest, 'dist'), { recursive: true });
      await cp(join(REPO_ROOT, pkgDir, 'package.json'), join(dest, 'package.json'));
    }
    // `zod` and `lit`, `@ahling_dev/agent-ui-a2ui`'s and core's own runtime
    // dependencies: not a boundary concern like the two scoped packages
    // above, so a plain symlink to the real installed copy is fine here —
    // the failure this script exists to route around is specifically Node
    // resolving a dynamic `import()` relative to `packages/core`'s OWN real
    // path, not a general aversion to symlinks.
    for (const dep of ['zod', 'lit']) {
      const real = await realpath(join(REPO_ROOT, 'packages/core/node_modules', dep));
      await symlink(real, join(scratch, 'node_modules', dep), 'dir');
    }

    const entry = join(scopeDir, 'agent-ui-core', 'dist', 'mcp-server', 'index.js');
    const mod = (await import(pathToFileURL(entry).href)) as McpServerModule;

    const valid = await mod.validateA2uiPayload({
      payload: { version: 'v1.0', createSurface: { surfaceId: 'surface-1', catalogId: 'aui://agent-ui/v1' } },
    });
    assert(valid.ok, `expected the valid createSurface payload to be accepted: ${JSON.stringify(valid)}`);
    assert(valid.payload?.['valid'] === true, `expected valid: true, got ${JSON.stringify(valid)}`);

    const invalid = await mod.validateA2uiPayload({ payload: { version: 'v1.0' } });
    assert(invalid.ok, `expected a well-formed call answering valid: false, not a tool error: ${JSON.stringify(invalid)}`);
    assert(
      invalid.payload?.['valid'] === false && Array.isArray(invalid.payload['issues']),
      `expected valid: false with issues, got ${JSON.stringify(invalid)}`,
    );

    console.log(
      'mcp-server-a2ui-integration: PASSED — validate_a2ui_payload resolved the real @ahling_dev/agent-ui-a2ui ' +
        'from a consumer-shaped node_modules and validated both a real accept and a real reject.',
    );
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
