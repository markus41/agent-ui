/**
 * Regenerates the expected snapshot of every AG-UI golden fixture from its own
 * event stream, so a reducer change lands as a reviewed diff in
 * `fixtures/ag-ui/` instead of a hand-edited expectation.
 *
 * The hand-written fields — $comment, name, description, events,
 * transportFailure, twin, selectors — are preserved exactly; only `expected`
 * is rewritten. (Corrected 2026-09-03: this script predates the `$comment`
 * provenance convention and silently dropped it on every fixture it touched
 * until this fix — caught by inspecting a regeneration diff before
 * committing it, never trust "it says updated" without reading what moved.)
 * `transportFailure`, when present, is applied via `recordAgUiTransportFailure`
 * AFTER the event fold — it is not an AG-UI event and cannot be expressed as
 * one, so `expected` still reflects it even though `events` never does.
 *
 *   pnpm snapshot:ag-ui
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  createAgentRunViewModel,
  recordAgUiTransportFailure,
  reduceAgUiEvents,
} from '../packages/ag-ui/src/reducer.js';

const FIXTURE_DIR = resolve(import.meta.dirname, '../fixtures/ag-ui');

interface GoldenFixture {
  readonly $comment?: string;
  readonly name: string;
  readonly description: string;
  readonly events: readonly unknown[];
  readonly transportFailure?: { readonly message: string; readonly code?: string };
  readonly twin?: string;
  readonly selectors?: unknown;
  expected: unknown;
}

const files = readdirSync(FIXTURE_DIR)
  .filter((entry) => entry.endsWith('.json'))
  .sort();
if (files.length === 0) throw new Error(`No AG-UI fixtures found in ${FIXTURE_DIR}`);

let changed = 0;
for (const file of files) {
  const path = join(FIXTURE_DIR, file);
  const source = readFileSync(path, 'utf8');
  const fixture = JSON.parse(source) as GoldenFixture;
  if (fixture.name !== file.replace(/\.json$/u, '')) {
    throw new Error(`${file}: "name" must match the file name.`);
  }
  const folded = reduceAgUiEvents(createAgentRunViewModel(), fixture.events);
  const snapshot =
    fixture.transportFailure === undefined
      ? folded
      : recordAgUiTransportFailure(folded, fixture.transportFailure.message, fixture.transportFailure.code);
  const next = {
    ...(fixture.$comment === undefined ? {} : { $comment: fixture.$comment }),
    name: fixture.name,
    description: fixture.description,
    events: fixture.events,
    ...(fixture.transportFailure === undefined ? {} : { transportFailure: fixture.transportFailure }),
    ...(fixture.twin === undefined ? {} : { twin: fixture.twin }),
    ...(fixture.selectors === undefined ? {} : { selectors: fixture.selectors }),
    expected: snapshot,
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
console.log(`AG-UI fixtures: ${files.length} replayed, ${changed} rewritten.`);
