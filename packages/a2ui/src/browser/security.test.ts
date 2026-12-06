import { describe, expect, it } from 'vitest';
import { inspectSurfaceMessage } from './security.js';

const limits = {
  maxMessageBytes: 1_024,
  maxMessageDepth: 6,
  maxMessageValues: 40,
};
const actions = new Set(['save']);

function inspect(input: unknown) {
  return inspectSurfaceMessage(input, limits, actions, 'surface');
}

describe('Effect A2UI message preflight', () => {
  it.each([
    ['javascript:alert(1)', 'URL must be relative'],
    ['data:text/html,<script>alert(1)</script>', 'executable markup'],
    ['https://user:secret@example.invalid/path', 'URL must be relative'],
  ])('rejects hostile URL or markup %s', (url, message) => {
    expect(inspect({ imageUrl: url }).some((problem) => problem.message.includes(message))).toBe(true);
  });

  it('rejects oversize, deep, and over-count messages', () => {
    expect(inspect({ text: 'x'.repeat(2_000) })[0]?.message).toContain('UTF-8 bytes');
    expect(
      inspect({ a: { b: { c: { d: { e: { f: { g: true } } } } } } }).some((problem) =>
        problem.message.includes('depth'),
      ),
    ).toBe(true);
    expect(
      inspect({ values: Array.from({ length: 50 }, (_, index) => index) }).some((problem) =>
        problem.message.includes('JSON values'),
      ),
    ).toBe(true);
  });

  it('rejects action spoofing, function calls, and cross-surface updates', () => {
    expect(inspect({ action: { event: { name: 'deleteEverything' } } })[0]?.message).toContain('allowlist');
    expect(inspect({ value: { call: 'runTool', args: {} } })[0]?.message).toContain('host functions');
    expect(inspect({ value: { '@call': 'runTool', args: {} } })[0]?.message).toContain('host functions');
    expect(inspect({ updateComponents: { surfaceId: 'other', components: [] } })[0]?.message).toContain('another surface');
  });

  it('accepts bounded relative and credential-free web targets with an allowlisted action', () => {
    expect(inspect({
      href: '/records/42',
      source: { url: 'https://example.invalid/evidence' },
      action: { event: { name: 'save', context: { id: 42 } } },
    })).toEqual([]);
  });
});
