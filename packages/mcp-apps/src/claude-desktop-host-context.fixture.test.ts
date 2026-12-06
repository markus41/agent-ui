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

type ClaudeDesktopHostContextFixture = {
  readonly $comment: string;
  readonly initializeResult: unknown;
  readonly hostContextChanged: unknown;
};

function fixture(): ClaudeDesktopHostContextFixture {
  return JSON.parse(
    readFileSync(
      join(import.meta.dirname, '../../../fixtures/mcp-apps/claude-desktop-host-context.json'),
      'utf8',
    ),
  ) as ClaudeDesktopHostContextFixture;
}

describe('claude-desktop host-context fixture', () => {
  it('documents its own provenance instead of claiming to be a recorded transcript', () => {
    expect(fixture().$comment).toMatch(/not recorded/i);
  });

  it('accepts the claude-desktop handshake with standardized style variables and full host context', () => {
    const contract = fixture();
    const initializeEnvelope = parseJsonRpcMessage(cloneJsonValue(contract.initializeResult));
    if (!initializeEnvelope || initializeEnvelope.kind !== 'success') {
      throw new Error('The claude-desktop fixture must contain a JSON-RPC initialize result.');
    }
    const initialized = parseInitializeResult(initializeEnvelope.result);

    expect(initialized.hostInfo).toEqual({ name: 'claude-desktop', version: '1.0.0' });
    expect(initialized.hostCapabilities).toEqual({
      openLinks: {},
      serverTools: { listChanged: true },
      serverResources: { listChanged: true },
      logging: {},
      message: { text: {}, image: {} },
      updateModelContext: { text: {}, structuredContent: {} },
      sandbox: {
        csp: { connectDomains: ['https://api.anthropic.com'] },
      },
    });
    expect(initialized.hostContext).toEqual({
      theme: 'dark',
      styles: {
        variables: {
          '--color-background-primary': 'light-dark(#ffffff, #191919)',
          '--color-background-secondary': 'light-dark(#f4f3ee, #262625)',
          '--color-text-primary': 'light-dark(#1a1a19, #f2f0e9)',
          '--color-text-secondary': 'light-dark(#5e5c57, #b8b6ad)',
          '--color-text-tertiary': 'light-dark(#8a877e, #86837a)',
          '--color-border-primary': 'light-dark(#e4e2da, #3a3936)',
          '--color-border-secondary': 'light-dark(#d3d0c6, #4a4844)',
          '--color-ring-primary': 'light-dark(#b45309, #d4915f)',
          '--font-sans': '"Styrene A", ui-sans-serif, system-ui, sans-serif',
          '--font-mono': '"Berkeley Mono", ui-monospace, SFMono-Regular, monospace',
          '--font-weight-normal': '400',
          '--font-weight-medium': '500',
          '--font-weight-semibold': '600',
          '--border-radius-sm': '4px',
          '--border-radius-md': '8px',
          '--border-radius-lg': '16px',
          '--border-width-regular': '1px',
          '--shadow-sm': '0 1px 2px rgba(0,0,0,0.20)',
          '--shadow-md': '0 8px 24px rgba(0,0,0,0.24)',
          '--shadow-lg': '0 24px 48px rgba(0,0,0,0.28)',
        },
      },
      displayMode: 'inline',
      availableDisplayModes: ['inline', 'fullscreen', 'pip'],
      containerDimensions: { maxWidth: 800, maxHeight: 600 },
      locale: 'en-US',
      timeZone: 'America/Los_Angeles',
      platform: 'desktop',
      deviceCapabilities: { touch: false, hover: true },
      safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    });

    const changedEnvelope = parseJsonRpcMessage(cloneJsonValue(contract.hostContextChanged));
    if (!changedEnvelope || changedEnvelope.kind !== 'notification') {
      throw new Error('The claude-desktop fixture must contain a JSON-RPC host-context notification.');
    }
    expect(changedEnvelope.method).toBe('ui/notifications/host-context-changed');
    const changed = parseHostContext(changedEnvelope.params, true);
    expect(mergeHostContext(initialized.hostContext, changed!)).toMatchObject({
      displayMode: 'fullscreen',
      locale: 'en-GB',
      theme: 'dark',
      platform: 'desktop',
    });
  });
});
