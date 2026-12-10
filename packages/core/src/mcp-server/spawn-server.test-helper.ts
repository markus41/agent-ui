import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * Drives the REAL built `cli.js` as a child process — a plain `node`
 * invocation, never Vitest's own module runner.
 *
 * `validate_props`, `generate_usage`, and `add_component` lazily import
 * every built component module (`runtime-catalog.ts`) to reach each entry's
 * live Zod schema. Under Vitest's own environments (`happy-dom` AND, it turns
 * out, `node` — Lit falls back to `@lit-labs/ssr-dom-shim`'s own registry
 * there rather than a true no-op) that import goes through vite-node's SSR
 * module resolution, which does not give the same one-instance-per-file
 * guarantee a real Node process gives a component's bare, self-referencing
 * `@ahling_dev/agent-ui-core/components/<sibling>` import — so two components
 * that compose each other can define the same custom element tag twice and
 * throw. A real child process is the only thing that proves what
 * `agent-ui-kit-mcp` ACTUALLY does when installed and run, which is never
 * inside Vitest.
 */

// `import.meta.dirname` is THIS file's own location — `src/mcp-server` when
// Vitest runs the source directly, `dist/mcp-server` once built — so the
// built bin is reached the same way either way: two directories up to the
// package root, then back down into the real `dist/mcp-server/cli.js`.
const CLI_PATH = join(import.meta.dirname, '../../dist/mcp-server/cli.js');

export interface SpawnedRpcResult {
  readonly status: number | null;
  readonly stderr: string;
  readonly responses: readonly Record<string, unknown>[];
}

/** Sends each message as its own newline-delimited JSON-RPC line and collects every response line. */
export function callServerProcess(messages: readonly Record<string, unknown>[]): SpawnedRpcResult {
  const input = `${messages.map((message) => JSON.stringify(message)).join('\n')}\n`;
  const result = spawnSync(process.execPath, [CLI_PATH], { encoding: 'utf8', input });
  if (result.error) throw result.error;
  const responses = result.stdout
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { status: result.status, stderr: result.stderr, responses };
}

/** One `tools/call`, over a real child process, returning that call's response. */
export function callToolInProcess(name: string, args: Record<string, unknown> = {}): Record<string, unknown> {
  const result = callServerProcess([{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }]);
  if (result.status !== 0) throw new Error(`server process exited ${result.status}: ${result.stderr}`);
  const response = result.responses[0];
  if (!response) throw new Error(`server process answered nothing for tool "${name}": ${result.stderr}`);
  return response;
}

export function toolStructuredContent(response: Record<string, unknown>): Record<string, unknown> {
  const result = response['result'] as Record<string, unknown> | undefined;
  const value = result?.['structuredContent'];
  if (typeof value !== 'object' || value === null) throw new Error(`no structuredContent: ${JSON.stringify(response)}`);
  return value as Record<string, unknown>;
}
