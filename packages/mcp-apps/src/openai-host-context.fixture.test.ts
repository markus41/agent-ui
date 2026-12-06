import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  cloneJsonValue,
  mergeHostContext,
  parseHostContext,
  parseInitializeResult,
  parseJsonRpcMessage,
} from './protocol.js';

type OpenAiHostContextFixture = {
  readonly $comment: string;
  readonly initializeResult: unknown;
  readonly hostContextChanged: unknown;
};

function fixture(): OpenAiHostContextFixture {
  return JSON.parse(
    readFileSync(
      join(import.meta.dirname, '../../../fixtures/mcp-apps/openai-host-context.json'),
      'utf8',
    ),
  ) as OpenAiHostContextFixture;
}

describe('openai host-context fixture', () => {
  it('documents its own provenance instead of claiming to be a recorded transcript', () => {
    expect(fixture().$comment).toMatch(/not recorded/i);
  });

  it('accepts the openai handshake with standardized style variables and full host context', () => {
    const contract = fixture();
    const initializeEnvelope = parseJsonRpcMessage(cloneJsonValue(contract.initializeResult));
    if (!initializeEnvelope || initializeEnvelope.kind !== 'success') {
      throw new Error('The openai fixture must contain a JSON-RPC initialize result.');
    }
    const initialized = parseInitializeResult(initializeEnvelope.result);

    expect(initialized.hostInfo).toEqual({ name: 'chatgpt', version: '1.2026.226' });
    expect(initialized.hostCapabilities).toEqual({
      serverTools: {},
      downloadFile: {},
      sampling: { tools: {} },
      sandbox: { permissions: { clipboardWrite: {} } },
    });
    expect(initialized.hostContext).toEqual({
      theme: 'light',
      styles: {
        variables: {
          '--color-background-primary': 'light-dark(#ffffff, #0d0d0d)',
          '--color-background-secondary': 'light-dark(#f7f7f8, #1a1a1a)',
          '--color-text-primary': 'light-dark(#0d0d0d, #ececec)',
          '--color-text-secondary': 'light-dark(#5d5d5d, #b4b4b4)',
          '--color-text-tertiary': 'light-dark(#8e8ea0, #8e8ea0)',
          '--color-border-primary': 'light-dark(#e5e5e5, #2f2f2f)',
          '--color-border-secondary': 'light-dark(#d1d1d1, #3f3f3f)',
          '--color-ring-primary': 'light-dark(#10a37f, #19c37d)',
          '--font-sans': 'ui-sans-serif, -apple-system, "Segoe UI", sans-serif',
          '--font-mono': 'ui-monospace, "SFMono-Regular", monospace',
          '--font-weight-normal': '400',
          '--font-weight-medium': '500',
          '--font-weight-semibold': '600',
          '--border-radius-sm': '6px',
          '--border-radius-md': '12px',
          '--border-radius-lg': '20px',
          '--border-width-regular': '1px',
          '--shadow-sm': '0 1px 2px rgba(0,0,0,0.08)',
          '--shadow-md': '0 4px 16px rgba(0,0,0,0.12)',
          '--shadow-lg': '0 16px 40px rgba(0,0,0,0.16)',
        },
      },
      displayMode: 'inline',
      availableDisplayModes: ['inline', 'pip', 'fullscreen'],
      containerDimensions: { width: 400, maxHeight: 600 },
      locale: 'en-US',
      timeZone: 'UTC',
      platform: 'web',
      deviceCapabilities: { touch: true, hover: false },
      safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    });

    const changedEnvelope = parseJsonRpcMessage(cloneJsonValue(contract.hostContextChanged));
    if (!changedEnvelope || changedEnvelope.kind !== 'notification') {
      throw new Error('The openai fixture must contain a JSON-RPC host-context notification.');
    }
    expect(changedEnvelope.method).toBe('ui/notifications/host-context-changed');
    const changed = parseHostContext(changedEnvelope.params, true);
    expect(mergeHostContext(initialized.hostContext, changed!)).toMatchObject({
      theme: 'dark',
      displayMode: 'fullscreen',
      locale: 'en-US',
      platform: 'web',
    });
  });
});
