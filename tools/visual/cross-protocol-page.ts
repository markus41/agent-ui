import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { componentCssLayerPlugin } from '../../scripts/css-layer.mts';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeNonAscii } from './page.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../..');

/**
 * One panel per `fixtures/mcp-apps/*.json` interop fixture, each carrying
 * that host's own recorded-or-reconstructed `hostContext.styles.variables`.
 * `id` doubles as the fixture's filename stem and the `data-interop-host`
 * value a Playwright/vitest assertion selects the panel by.
 */
const INTEROP_HOSTS = [
  { id: 'installer', label: 'WagonWorks Desktop' },
  { id: 'claude-desktop', label: 'Claude Desktop' },
  { id: 'openai', label: 'ChatGPT' },
] as const;

type FixtureStyleVariables = Readonly<Record<string, string>>;

function readFixtureStyleVariables(id: string): FixtureStyleVariables {
  const fixturePath = join(repoRoot, `fixtures/mcp-apps/${id}-host-context.json`);
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as {
    readonly initializeResult: {
      readonly result: {
        readonly hostContext?: { readonly styles?: { readonly variables?: FixtureStyleVariables } };
      };
    };
  };
  return fixture.initializeResult.result.hostContext?.styles?.variables ?? {};
}

/** CSS rule setting a fixture's raw host variables on the panel that carries `selector`. */
function renderHostVariableRule(selector: string, variables: FixtureStyleVariables): string {
  const declarations = Object.entries(variables)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  return `${selector} {\n${declarations}\n}`;
}

/**
 * Static markup + CSS proving the MCP Apps token adapter (`mcp-apps.css`,
 * already inlined above) maps each interop fixture's own
 * `hostContext.styles.variables` onto `--aui-*` differently, without
 * bundling a second widget entry point: `aui-tool-call-card` upgrades
 * from the same scenario bundle already on the page, since a custom
 * element registers globally the moment its module runs, regardless of
 * where in the document an instance of the tag sits.
 */
function renderInteropSection(): { readonly styleRules: string; readonly bodyHtml: string } {
  const styleRules = INTEROP_HOSTS.map(({ id }) =>
    renderHostVariableRule(`[data-interop-host="${id}"]`, readFixtureStyleVariables(id)),
  ).join('\n\n');
  const panels = INTEROP_HOSTS.map(
    ({ id, label }) => `    <article data-host="mcp-apps" data-interop-host="${id}">
      <h3>${label}</h3>
      <aui-tool-call-card
        tool-name="generate_release_notes"
        phase="awaiting-approval"
        summary="Generate content-safe release notes for the reviewed changes."
        state="ready"
      ></aui-tool-call-card>
    </article>`,
  ).join('\n');
  const bodyHtml = `<section id="interop">
  <h2>Interop fixtures</h2>
  <p class="purpose">One tool-call widget under each host's own hostContext.styles.variables, through the MCP Apps token adapter.</p>
  <div class="interop-grid">
${panels}
  </div>
</section>`;
  return { styleRules, bodyHtml };
}

/** Build the production-package acceptance scenario into one content-safe widget document. */
export async function buildCrossProtocolPage(): Promise<string> {
  const result = await build({
    entryPoints: [join(repoRoot, 'tools/protocol-acceptance/cross-protocol-scenario.ts')],
    tsconfig: join(repoRoot, 'tsconfig.base.json'),
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    write: false,
    loader: { '.css': 'text' },
    plugins: [componentCssLayerPlugin()],
    define: { 'process.env.NODE_ENV': '"production"' },
    charset: 'ascii',
  });
  const script = result.outputFiles?.[0];
  if (script === undefined) throw new Error('esbuild produced no cross-protocol bundle');

  const rootTokens = readFileSync(join(repoRoot, 'packages/tokens/src/root.css'), 'utf8');
  const mcpTokens = readFileSync(
    join(repoRoot, 'packages/tokens/src/adapters/mcp-apps.css'),
    'utf8',
  );
  const a2uiTokens = readFileSync(
    join(repoRoot, 'packages/tokens/src/adapters/a2ui.css'),
    'utf8',
  );
  const interop = renderInteropSection();

  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cross-protocol render equivalence</title>
<style>
${rootTokens}
${mcpTokens}
${a2uiTokens}

${interop.styleRules}

* { box-sizing: border-box; }
body {
  margin: 0;
  padding: var(--aui-space-6, 24px);
  color: var(--aui-text, #f7f9fc);
  background: var(--aui-surface-base, #060b14);
  font-family: var(--aui-font-sans, system-ui, sans-serif);
}
main { max-width: 1440px; margin-inline: auto; }
h1 { margin-block: 0 var(--aui-space-2, 8px); font-size: 1.5rem; }
.purpose { margin-block: 0 var(--aui-space-6, 24px); color: var(--aui-text-soft, #b9c5d2); }
#app {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--aui-space-4, 16px);
}
[data-path] {
  min-inline-size: 0;
  padding: var(--aui-space-4, 16px);
  border: 1px solid var(--aui-line-subtle, rgba(255, 255, 255, 0.09));
  border-radius: var(--aui-radius-lg, 14px);
  background: var(--aui-surface-raised, #0b1521);
}
[data-path] h2 {
  margin-block: 0 var(--aui-space-3, 12px);
  font-size: var(--aui-fs-label, 0.875rem);
  color: var(--aui-text-soft, #b9c5d2);
}
[data-event-receipt] {
  display: block;
  margin-block-start: var(--aui-space-3, 12px);
  color: var(--aui-text-muted, #9aa5b1);
  font-size: var(--aui-fs-caption, 0.75rem);
}
@media (max-width: 760px) { #app { grid-template-columns: 1fr; } }
#interop { margin-block-start: var(--aui-space-6, 24px); }
#interop h2 { margin-block: 0 var(--aui-space-2, 8px); font-size: 1.125rem; }
.interop-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--aui-space-4, 16px);
  margin-block-start: var(--aui-space-4, 16px);
}
[data-interop-host] {
  min-inline-size: 0;
  padding: var(--aui-space-4, 16px);
  border: var(--aui-border-width-hairline, 1px) solid var(--aui-line-subtle, rgba(255, 255, 255, 0.09));
  border-radius: var(--aui-radius-lg, 14px);
  background: var(--aui-surface-raised, #0b1521);
  color: var(--aui-text, #f7f9fc);
}
[data-interop-host] h3 {
  margin-block: 0 var(--aui-space-3, 12px);
  font-size: var(--aui-fs-label, 0.875rem);
  color: var(--aui-text-soft, #b9c5d2);
}
@media (max-width: 760px) { .interop-grid { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<main>
  <h1>Cross-protocol render equivalence</h1>
  <p class="purpose">Synthetic, content-safe approval scenario through the production adapters.</p>
  <div id="app"></div>
  ${interop.bodyHtml}
</main>
<script>${escapeNonAscii(script.text)}</script>
</body>
</html>`;
}
