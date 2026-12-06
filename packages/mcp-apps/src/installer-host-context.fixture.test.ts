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

type InstallerHostContextFixture = {
  readonly initializeResult: unknown;
  readonly hostContextChanged: unknown;
};

function fixture(): InstallerHostContextFixture {
  return JSON.parse(
    readFileSync(
      join(import.meta.dirname, '../../../fixtures/mcp-apps/installer-host-context.json'),
      'utf8',
    ),
  ) as InstallerHostContextFixture;
}

describe('installer host-context fixture', () => {
  it('accepts the desktop handshake and preserves omitted context fields across its update', () => {
    const contract = fixture();
    const initializeEnvelope = parseJsonRpcMessage(cloneJsonValue(contract.initializeResult));
    if (!initializeEnvelope || initializeEnvelope.kind !== 'success') {
      throw new Error('The installer fixture must contain a JSON-RPC initialize result.');
    }
    const initialized = parseInitializeResult(initializeEnvelope.result);

    const changedEnvelope = parseJsonRpcMessage(cloneJsonValue(contract.hostContextChanged));
    if (!changedEnvelope || changedEnvelope.kind !== 'notification') {
      throw new Error('The installer fixture must contain a JSON-RPC host-context notification.');
    }
    expect(changedEnvelope.method).toBe('ui/notifications/host-context-changed');
    const changed = parseHostContext(changedEnvelope.params, true);

    expect(mergeHostContext(initialized.hostContext, changed!)).toEqual({
      theme: 'dark',
      styles: { variables: { '--aui-surface': '#17191d' } },
      displayMode: 'fullscreen',
      availableDisplayModes: ['inline', 'fullscreen', 'pip'],
      containerDimensions: { height: 720, maxWidth: 1280 },
      locale: 'de-DE',
      platform: 'desktop',
      safeAreaInsets: { top: 20, right: 0, bottom: 34, left: 0 },
    });
  });
});
