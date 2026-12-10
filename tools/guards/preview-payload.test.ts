// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { mountEntry } from './a11y-harness.js';

beforeAll(loadRealCatalog);

describe('catalog preview payloads', () => {
  function entryNamed(name: string) {
    const entry = getCatalog().find((candidate) => candidate.name === name);
    expect(entry).toBeDefined();
    return entry!;
  }

  it('renders a populated, mixed-kind DataGrid with several rows', async () => {
    const surface = await mountEntry(entryNamed('DataGrid'), 'ready');
    try {
      const rows = [...surface.root.querySelectorAll('tbody tr')];
      const dataCells = rows.flatMap((row) => [
        ...row.querySelectorAll<HTMLElement>('td:not(.select)'),
      ]);

      expect(rows).toHaveLength(3);
      expect(dataCells.length).toBeGreaterThanOrEqual(9);
      expect(dataCells.every((cell) => (cell.textContent ?? '').trim().length > 0)).toBe(true);
      expect(surface.root.querySelectorAll('td.num')).toHaveLength(3);
      expect(surface.root.querySelectorAll('.badge')).toHaveLength(3);
    } finally {
      surface.cleanup();
    }
  });

  it('renders a Chart with enough categories to draw a line, not one isolated point', async () => {
    const surface = await mountEntry(entryNamed('Chart'), 'ready');
    try {
      const line = surface.root.querySelector('.series-line');
      expect(line).not.toBeNull();
      expect(line?.getAttribute('d')?.match(/\bL/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    } finally {
      surface.cleanup();
    }
  });

  it('renders a StatTile sparkline with several trend points', async () => {
    const surface = await mountEntry(entryNamed('StatTile'), 'ready');
    try {
      const line = surface.root.querySelector('.spark-line');
      expect(line).not.toBeNull();
      expect(line?.getAttribute('d')?.match(/\bL/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    } finally {
      surface.cleanup();
    }
  });
});
