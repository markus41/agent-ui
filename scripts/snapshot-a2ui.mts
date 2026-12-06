/**
 * Regenerates the expected snapshot of every runtime-layer A2UI golden
 * fixture from its own message sequence, so a runtime change lands as a
 * reviewed diff in `fixtures/a2ui/` instead of a hand-edited expectation.
 * Mirrors `snapshot-ag-ui.mts` exactly, one protocol package over.
 *
 * `fixtures/a2ui/` holds two fixture layers side by side, discriminated by
 * the `layer` field rather than filename: `"runtime"` fixtures are folded
 * through `createA2UIRuntime` here and replayed by
 * `tools/protocol-acceptance/a2ui-golden-fixtures.test.ts`; `"parse"`
 * fixtures are parsed message-by-message through `parseA2UIMessage` and
 * replayed by `packages/a2ui/src/protocol-fixtures.test.ts` instead. This
 * script only touches `"runtime"` fixtures — running it against a `"parse"`
 * fixture's messages would silently reinterpret them at the wrong layer.
 *
 * The hand-written fields — name, layer, description, messages,
 * runtimeOptions — are preserved exactly; only `expected` and
 * `expectedResults` are rewritten.
 *
 *   pnpm snapshot:a2ui
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createA2UIRuntime, toA2UICatalog, type A2UIRuntimeOptions } from '../packages/a2ui/src/index.js';
import { ToolCallCardEntry } from '../packages/core/dist/components/tool-call-card/tool-call-card.js';
import { HonestStateEntry } from '../packages/core/dist/components/honest-state/honest-state.js';
import { ListRowEntry } from '../packages/core/dist/components/list-row/list-row.js';
import { DialogEntry } from '../packages/core/dist/components/dialog/dialog.js';

const FIXTURE_DIR = resolve(import.meta.dirname, '../fixtures/a2ui');
const CATALOG = toA2UICatalog([ToolCallCardEntry, HonestStateEntry, ListRowEntry, DialogEntry]);

interface GoldenFixture {
  readonly name: string;
  readonly layer: 'runtime' | 'parse';
  readonly description: string;
  readonly messages: readonly unknown[];
  readonly runtimeOptions?: Partial<Pick<A2UIRuntimeOptions, 'onUnknownComponent'>>;
  expected: unknown;
  expectedResults?: readonly boolean[];
}

const files = readdirSync(FIXTURE_DIR)
  .filter((entry) => entry.endsWith('.json'))
  .map((file) => ({ file, fixture: JSON.parse(readFileSync(join(FIXTURE_DIR, file), 'utf8')) as GoldenFixture }))
  .filter(({ fixture }) => fixture.layer === 'runtime')
  .map(({ file }) => file)
  .sort();
if (files.length === 0) throw new Error(`No runtime-layer A2UI fixtures found in ${FIXTURE_DIR}`);

let changed = 0;
for (const file of files) {
  const path = join(FIXTURE_DIR, file);
  const source = readFileSync(path, 'utf8');
  const fixture = JSON.parse(source) as GoldenFixture;
  if (fixture.name !== file.replace(/\.json$/u, '')) {
    throw new Error(`${file}: "name" must match the file name.`);
  }
  const runtime = createA2UIRuntime({
    catalog: CATALOG,
    ...(fixture.runtimeOptions ?? {}),
  } as A2UIRuntimeOptions);
  const results = fixture.messages.map((message) => runtime.apply(message as never).ok);
  const next = {
    name: fixture.name,
    layer: fixture.layer,
    description: fixture.description,
    ...(fixture.runtimeOptions === undefined ? {} : { runtimeOptions: fixture.runtimeOptions }),
    messages: fixture.messages,
    expected: runtime.getSnapshot(),
    expectedResults: results,
  };
  const text = `${JSON.stringify(next, null, 2)}\n`;
  if (text === source) {
    console.log(`unchanged ${file}`);
    continue;
  }
  writeFileSync(path, text, 'utf8');
  changed += 1;
  console.log(`updated   ${file}`);
}
console.log(`A2UI runtime fixtures: ${files.length} replayed, ${changed} rewritten.`);
