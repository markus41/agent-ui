import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { createCatalogMcpServer, JSON_RPC_ERROR, type JsonRpcResponse } from './server.js';
import { readCatalogSource } from './source.js';
import { MCP_PROMPTS, renderPrompt } from './prompts.js';

const source = readCatalogSource(join(import.meta.dirname, '../../dist'));
const server = createCatalogMcpServer(source);
let nextId = 0;
function request(method: string, params?: Record<string, unknown>): JsonRpcResponse {
  const response = server.handle({ jsonrpc: '2.0', id: ++nextId, method, ...(params ? { params } : {}) });
  if (!response || response instanceof Promise) throw new Error(`${method} did not answer synchronously`);
  return response;
}

describe('prompts/list', () => {
  it('lists build-surface and review-surface-accessibility, each with its arguments', () => {
    const prompts = request('prompts/list').result?.['prompts'] as { name: string; arguments: unknown[] }[];
    expect(prompts.map((prompt) => prompt.name).sort()).toEqual(['build-surface', 'review-surface-accessibility']);
    expect(prompts).toHaveLength(MCP_PROMPTS.length);
    for (const prompt of prompts) expect(prompt.arguments.length).toBeGreaterThan(0);
  });
});

describe('prompts/get', () => {
  it('renders build-surface with the given intent and mode woven into the message text', () => {
    const response = request('prompts/get', { name: 'build-surface', arguments: { intent: 'approve a refund', mode: 'a2ui' } });
    const result = response.result as { description: string; messages: { role: string; content: { text: string } }[] };
    expect(result.description).toBeTruthy();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]?.role).toBe('user');
    const text = result.messages[0]?.content.text ?? '';
    expect(text).toContain('approve a refund');
    expect(text).toContain('a2ui');
    expect(text).toContain('search_components');
    expect(text).toContain('validate_props');
    expect(text.indexOf('prepare_surface')).toBeLessThan(text.indexOf('search_recipes'));
    expect(text.indexOf('search_recipes')).toBeLessThan(text.indexOf('search_components'));
    expect(text).toContain('surfaceId');
    expect(text).toContain('theme_overrides');
    expect(text).toContain('If the host cannot render');
  });

  it('renders review-surface-accessibility with the given html woven in, and covers all five checks', () => {
    const html = '<aui-badge state="ready"></aui-badge>';
    const response = request('prompts/get', { name: 'review-surface-accessibility', arguments: { html } });
    const text = (response.result as { messages: { content: { text: string } }[] }).messages[0]?.content.text ?? '';
    expect(text).toContain(html);
    for (const topic of ['loading', 'contrast_check', 'focus', 'announce', 'aria']) {
      expect(text.toLowerCase()).toContain(topic);
    }
  });

  it('falls back to a placeholder when an argument is omitted', () => {
    const response = request('prompts/get', { name: 'build-surface', arguments: {} });
    const text = (response.result as { messages: { content: { text: string } }[] }).messages[0]?.content.text ?? '';
    expect(text.length).toBeGreaterThan(0);
  });

  it('answers invalid params for an unknown prompt or a missing name', () => {
    expect(request('prompts/get', { name: 'not-a-prompt' }).error?.code).toBe(JSON_RPC_ERROR.invalidParams);
    expect(request('prompts/get', {}).error?.code).toBe(JSON_RPC_ERROR.invalidParams);
  });
});

describe('renderPrompt (unit)', () => {
  it('returns undefined for an unknown prompt name', () => {
    expect(renderPrompt('not-a-prompt', {})).toBeUndefined();
  });
});
