import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { createCatalogMcpServer, type JsonRpcResponse } from './server.js';
import { readCatalogSource } from './source.js';

const source = readCatalogSource(join(import.meta.dirname, '../../dist'));
const server = createCatalogMcpServer(source);
let nextId = 0;
function call(name: string, args: Record<string, unknown> = {}): JsonRpcResponse {
  const response = server.handle({ jsonrpc: '2.0', id: ++nextId, method: 'tools/call', params: { name, arguments: args } });
  if (!response || response instanceof Promise) throw new Error(`${name} did not answer synchronously`);
  return response;
}
function structured(response: JsonRpcResponse): Record<string, unknown> {
  const value = response.result?.['structuredContent'];
  if (typeof value !== 'object' || value === null) throw new Error(`no structuredContent: ${JSON.stringify(response)}`);
  return value as Record<string, unknown>;
}

describe('widget_resource_metadata', () => {
  it.each([
    ['aui-tool-call-card', 'ui://aui/tool-call-card'],
    ['aui-diff', 'ui://aui/diff-view'],
  ])('uses the widget build address for %s', (tag, uri) => {
    const payload = structured(call('widget_resource_metadata', { tag }));
    expect(payload).toMatchObject({
      resource: { uri, mimeType: 'text/html;profile=mcp-app' },
      toolMeta: { ui: { resourceUri: uri, visibility: ['model', 'app'] } },
    });
  });

  it('validates a caller-supplied uri instead of deriving one', () => {
    const payload = structured(call('widget_resource_metadata', { tag: 'aui-badge', uri: 'ui://my-host/badge-widget' }));
    expect((payload['resource'] as { uri: string }).uri).toBe('ui://my-host/badge-widget');
  });

  it('rejects a malformed uri and an unknown entry', () => {
    expect(call('widget_resource_metadata', { tag: 'aui-badge', uri: 'not-a-uri' }).error?.code).toBe(-32602);
    const unknown = call('widget_resource_metadata', { tag: 'aui-not-a-component' });
    expect(unknown.error).toBeUndefined();
    expect(unknown.result?.['isError']).toBe(true);
    expect(call('widget_resource_metadata', {}).error?.code).toBe(-32602);
  });
});
