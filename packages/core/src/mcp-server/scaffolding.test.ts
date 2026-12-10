import { describe, expect, it, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCatalogMcpServer, type JsonRpcResponse } from './server.js';
import { readCatalogSource } from './source.js';
import { callServerProcess } from './spawn-server.test-helper.js';

const source = readCatalogSource(join(import.meta.dirname, '../../dist'));

/**
 * Deliberately does NOT call `resetRuntimeCatalogCache` between tests:
 * `loadRuntimeCatalog` dynamically imports 81 built component modules, each
 * of which calls `@customElement` — a SECOND real import of the same built
 * module (under Vitest's happy-dom environment, where the browser condition
 * makes that decorator call the real `customElements.define`, unlike plain
 * Node) throws "already been used with this registry". Loading once and
 * reusing the cache across every test in this file is also the production
 * behavior: a long-running server process loads the runtime catalog once.
 */
function serverAsync() {
  const server = createCatalogMcpServer(source);
  let nextId = 0;
  async function call(name: string, args: Record<string, unknown> = {}): Promise<JsonRpcResponse> {
    const response = await Promise.resolve(
      server.handle({ jsonrpc: '2.0', id: ++nextId, method: 'tools/call', params: { name, arguments: args } }),
    );
    if (!response) throw new Error(`${name} answered nothing`);
    return response;
  }
  function structured(response: JsonRpcResponse): Record<string, unknown> {
    const value = response.result?.['structuredContent'];
    if (typeof value !== 'object' || value === null) throw new Error(`no structuredContent: ${JSON.stringify(response)}`);
    return value as Record<string, unknown>;
  }
  return { call, structured };
}

describe('generate_usage', () => {
  it('generates html, lit, a2ui and effect snippets for the preview props', async () => {
    const { call, structured } = serverAsync();

    const html = structured(await call('generate_usage', { tag: 'aui-stat-tile', mode: 'html' }));
    expect(html['import']).toBe('@ahling_dev/agent-ui-core/components/stat-tile');
    expect(html['snippet']).toContain('<aui-stat-tile');

    const lit = structured(await call('generate_usage', { tag: 'aui-stat-tile', mode: 'lit' }));
    expect(lit['snippet']).toContain('html`<aui-stat-tile');

    const effect = structured(await call('generate_usage', { tag: 'aui-stat-tile', mode: 'effect' }));
    expect(effect['snippet']).toContain('mountControlled("aui-stat-tile"');

    const a2ui = structured(await call('generate_usage', { tag: 'aui-stat-tile', mode: 'a2ui' }));
    expect(a2ui['createSurface']).toBeTruthy();
    expect(a2ui['updateComponents']).toBeTruthy();
  });

  // Through a real child process (`spawn-server.test-helper.ts`): passing
  // explicit props exercises `runtime-catalog.ts`'s dynamic import of every
  // built component module, which Vitest's own module runner cannot host
  // reliably (see that helper's doc comment).
  it('validates given props against the real schema before generating', () => {
    const [rejected, accepted] = callServerProcess([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'generate_usage', arguments: { tag: 'aui-tool-call-card', mode: 'html', props: { state: 'not-a-state' } } },
      },
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'generate_usage',
          arguments: { tag: 'aui-tool-call-card', mode: 'html', props: { toolName: 'search', phase: 'succeeded', state: 'ready' } },
        },
      },
    ]).responses;
    expect((rejected?.['error'] as { code: number } | undefined)?.code).toBe(-32602);
    expect(JSON.stringify((rejected?.['error'] as { message: string } | undefined)?.message)).toContain('state');
    expect(accepted?.['error']).toBeUndefined();
  });

  it('requires mode and a selector', async () => {
    const { call } = serverAsync();
    expect((await call('generate_usage', { tag: 'aui-badge' })).error?.code).toBe(-32602);
    expect((await call('generate_usage', { mode: 'html' })).error?.code).toBe(-32602);
    expect((await call('generate_usage', { tag: 'aui-badge', mode: 'bogus' })).error?.code).toBe(-32602);
  });
});

describe('add_component', () => {
  let projectDir: string;
  afterEach(() => {
    if (projectDir) rmSync(projectDir, { recursive: true, force: true });
  });

  it('plans (apply: false, the default) without writing anything', async () => {
    const { call, structured } = serverAsync();
    projectDir = mkdtempSync(join(tmpdir(), 'add-component-'));
    const payload = structured(await call('add_component', { projectDir, tag: 'aui-badge', mode: 'html' }));
    expect(payload['applied']).toBe(false);
    const plannedWrites = payload['plannedWrites'] as { importLine: string; tokensImportLine?: string; snippet: string };
    expect(plannedWrites.importLine).toBe("import '@ahling_dev/agent-ui-core/components/badge';");
    expect(plannedWrites.tokensImportLine).toBe("import '@ahling_dev/agent-ui-tokens/root.css';");
    expect(plannedWrites.snippet).toContain('<aui-badge');
  });

  it('apply: true writes the imports and snippet, idempotently on a second call', async () => {
    const { call, structured } = serverAsync();
    projectDir = mkdtempSync(join(tmpdir(), 'add-component-'));
    const entryFile = 'src/agent-ui.ts';

    const first = structured(await call('add_component', { projectDir, tag: 'aui-badge', mode: 'html', apply: true, entryFile }));
    expect(first['applied']).toBe(true);
    const filePath = join(projectDir, entryFile);
    const firstText = readFileSync(filePath, 'utf8');
    expect(firstText).toContain("import '@ahling_dev/agent-ui-tokens/root.css';");
    expect(firstText).toContain("import '@ahling_dev/agent-ui-core/components/badge';");
    expect(firstText).toContain('<aui-badge');

    const second = structured(await call('add_component', { projectDir, tag: 'aui-badge', mode: 'html', apply: true, entryFile }));
    expect(second['applied']).toBe(true);
    const secondText = readFileSync(filePath, 'utf8');
    // Idempotent: the tokens and component imports are not duplicated, and
    // the marked block is replaced in place rather than appended again.
    expect(secondText.match(/@ahling_dev\/agent-ui-tokens\/root\.css/g)?.length).toBe(1);
    expect(secondText.match(/@ahling_dev\/agent-ui-core\/components\/badge/g)?.length).toBe(1);
    expect(secondText.match(/agent-ui-kit:add_component/g)?.length).toBe(2);
  });

  it('refuses an entryFile that resolves outside projectDir, and never touches node_modules', async () => {
    const { call } = serverAsync();
    projectDir = mkdtempSync(join(tmpdir(), 'add-component-'));
    const escape = await call('add_component', { projectDir, tag: 'aui-badge', mode: 'html', entryFile: '../outside.ts' });
    expect(escape.error?.code).toBe(-32602);

    const nodeModules = await call('add_component', {
      projectDir,
      tag: 'aui-badge',
      mode: 'html',
      entryFile: 'node_modules/evil.ts',
    });
    expect(nodeModules.error?.code).toBe(-32602);

    const absolute = await call('add_component', { projectDir, tag: 'aui-badge', mode: 'html', entryFile: '/etc/passwd' });
    expect(absolute.error?.code).toBe(-32602);
  });

  it('requires an absolute projectDir and a mode', async () => {
    const { call } = serverAsync();
    expect((await call('add_component', { projectDir: 'relative/path', tag: 'aui-badge', mode: 'html' })).error?.code).toBe(-32602);
    expect((await call('add_component', { tag: 'aui-badge', mode: 'html' })).error?.code).toBe(-32602);
  });
});
