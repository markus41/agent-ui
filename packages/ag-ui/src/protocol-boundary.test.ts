import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('official SDK isolation', () => {
  it('confines @ag-ui imports to protocol.ts', () => {
    const sourceDirectory = dirname(fileURLToPath(import.meta.url));
    const offenders = readdirSync(sourceDirectory)
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .filter((name) => readFileSync(join(sourceDirectory, name), 'utf8').includes("from '@ag-ui/"))
      .map((name) => basename(name));
    expect(offenders).toEqual(['protocol.ts']);
  });
});
