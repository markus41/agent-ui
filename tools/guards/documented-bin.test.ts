import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  DOCUMENTED_BINS,
  documentationFiles,
  findUnresolvableBinInvocations,
  scanDocumentedBins,
} from './documented-bin.js';
import { REPO_ROOT } from './source-scan.js';

const BIN = 'agent-ui-kit-catalog-mcp';
const OWNER = '@ahling_dev/agent-ui-core';

describe('documented bin invocations', () => {
  it('names the owning package in every documented invocation', () => {
    expect(scanDocumentedBins()).toEqual([]);
  });

  it('scans the pages that actually document the server', () => {
    const files = documentationFiles();
    for (const page of [
      'README.md',
      'docs/agents/README.md',
      'docs/mcp-apps/catalog-server.md',
      'packages/core/README.md',
    ]) {
      expect(files).toContain(page);
    }
  });

  it('keeps the bin registered against the package that declares it', () => {
    const corePackage = JSON.parse(
      readFileSync(`${REPO_ROOT}/packages/core/package.json`, 'utf8'),
    ) as { name: string; bin?: Record<string, string> };
    for (const [bin, owner] of DOCUMENTED_BINS) {
      expect(corePackage.bin?.[bin], `${bin} is declared by ${owner}`).toBeTypeOf('string');
      expect(corePackage.name).toBe(owner);
    }
  });

  // RED PROOF: the exact text this branch replaced. Both shapes that shipped
  // broken -- the shell line and the launch config -- must be reported.
  it('flags a shell invocation that omits the package', () => {
    const found = findUnresolvableBinInvocations(
      ['```sh', `claude mcp add agent-ui -- npx -y ${BIN}`, '```'].join('\n'),
      'planted.md',
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ bin: BIN, owner: OWNER, file: 'planted.md' });
  });

  it('flags a launch config whose args omit the package', () => {
    const found = findUnresolvableBinInvocations(
      `{ "mcpServers": { "agent-ui": { "command": "npx", "args": ["-y", "${BIN}"] } } }`,
      'planted.md',
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.invocation).toContain('"args"');
  });

  it('accepts the fixed forms', () => {
    expect(
      findUnresolvableBinInvocations(`npx -p ${OWNER} ${BIN}`, 'planted.md'),
    ).toEqual([]);
    expect(
      findUnresolvableBinInvocations(
        `{ "command": "npx", "args": ["-y", "-p", "${OWNER}", "${BIN}"] }`,
        'planted.md',
      ),
    ).toEqual([]);
  });

  it('leaves a prose mention and a direct node path alone', () => {
    expect(
      findUnresolvableBinInvocations(
        [
          `The first row has shipped: the bin is \`${BIN}\`.`,
          '{ "command": "node", "args": ["./node_modules/@ahling_dev/agent-ui-core/dist/mcp-server/cli.js"] }',
        ].join('\n'),
        'planted.md',
      ),
    ).toEqual([]);
  });
});
