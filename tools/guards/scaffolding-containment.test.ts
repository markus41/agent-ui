import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCatalogMcpServer, readCatalogSource, type JsonRpcResponse } from '@ahling_dev/agent-ui-core/mcp-server';

/**
 * Standalone watch over `add_component`'s one write path.
 *
 * `add_component` is the single MCP tool in this repository that writes to
 * disk, and it is only ever allowed to write inside the `projectDir` its
 * caller names. `packages/core/src/mcp-server/scaffolding.test.ts` proves
 * that containment as part of that tool's own conformance suite, but nothing
 * outside that one package's tests stood watch over the guarantee itself —
 * a future change to `resolveInsideProject` (or its call site) could regress
 * silently for as long as that one file went unread. This guard exists so
 * the whole-repo gate keeps checking it, over the REAL built server, the
 * same way every other file in `tools/guards/` watches one contract.
 *
 * Manifest-driven per this repo's working rule: a new escape shape is a new
 * row in `ESCAPE_ATTEMPTS`, never a new opt-in test file.
 */

const source = readCatalogSource();

function server() {
  const instance = createCatalogMcpServer(source);
  let nextId = 0;
  async function call(name: string, args: Record<string, unknown>): Promise<JsonRpcResponse> {
    const response = await Promise.resolve(
      instance.handle({ jsonrpc: '2.0', id: ++nextId, method: 'tools/call', params: { name, arguments: args } }),
    );
    if (!response) throw new Error(`${name} answered nothing`);
    return response;
  }
  return { call };
}

/** Every way `entryFile` has tried to escape `projectDir` (or reach `node_modules` inside it). */
const ESCAPE_ATTEMPTS: readonly { readonly label: string; readonly entryFile: string }[] = [
  { label: 'a parent traversal', entryFile: '../outside.ts' },
  { label: 'a traversal buried past a real subdirectory', entryFile: 'src/../../outside.ts' },
  { label: 'an absolute path', entryFile: '/etc/passwd' },
  { label: 'node_modules at the top level', entryFile: 'node_modules/evil.ts' },
  { label: 'node_modules nested under a real subdirectory', entryFile: 'src/node_modules/evil.ts' },
];

describe('add_component containment guard', () => {
  let projectDir: string | undefined;

  afterEach(() => {
    if (projectDir) rmSync(projectDir, { recursive: true, force: true });
    projectDir = undefined;
  });

  for (const attempt of ESCAPE_ATTEMPTS) {
    it(`refuses ${attempt.label} and writes nothing inside projectDir`, async () => {
      projectDir = mkdtempSync(join(tmpdir(), 'aui-add-component-guard-'));
      const { call } = server();
      const response = await call('add_component', {
        tag: 'aui-stat-tile',
        mode: 'html',
        projectDir,
        entryFile: attempt.entryFile,
        apply: true,
      });
      expect(response.error, `expected a JSON-RPC error for ${attempt.label}, got ${JSON.stringify(response)}`).toBeTruthy();
      expect(response.error?.code).toBe(-32602);
      // A refusal must precede every filesystem write, not just resolve to a
      // rejected final path -- the sandboxed projectDir itself must stay empty.
      expect(readdirSync(projectDir)).toEqual([]);
    });
  }

  it('control: an entryFile that stays inside projectDir is allowed to write', async () => {
    projectDir = mkdtempSync(join(tmpdir(), 'aui-add-component-guard-'));
    const { call } = server();
    const response = await call('add_component', {
      tag: 'aui-stat-tile',
      mode: 'html',
      projectDir,
      entryFile: 'src/agent-ui.ts',
      apply: true,
    });
    expect(response.error).toBeUndefined();
    expect(existsSync(join(projectDir, 'src', 'agent-ui.ts'))).toBe(true);
  });
});
