import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PACK_PIN_SCHEMA, writtenPackPin } from './pack-pin.mts';

test('pins the source commit and hashes the tarball bytes on disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aui-pin-'));
  const bytes = Buffer.from('tarball bytes');
  await writeFile(join(dir, 'pkg-1.0.0.tgz'), bytes);
  const pin = await writtenPackPin(
    dir,
    [{ name: '@scope/pkg', version: '1.0.0', filename: 'pkg-1.0.0.tgz' }],
    { commit: 'abc123', dirty: false },
    'https://example.test/repo',
  );
  assert.equal(pin.schema, PACK_PIN_SCHEMA);
  assert.deepEqual(pin.source, { repository: 'https://example.test/repo', commit: 'abc123', dirty: false });
  assert.equal(pin.packages[0]?.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(pin.packages[0]?.bytes, bytes.length);
});
