import { describe, expect, it } from 'vitest';
import { applyJsonPatch, JsonPatchError, safeApplyJsonPatch } from './json-patch.js';

describe('RFC 6902 JSON Patch', () => {
  it('applies add, remove, replace, copy, move, and test atomically', () => {
    const source = { title: 'Draft', tags: ['one', 'two'], nested: { count: 1 } };
    const result = applyJsonPatch(source, [
      { op: 'test', path: '/title', value: 'Draft' },
      { op: 'replace', path: '/title', value: 'Ready' },
      { op: 'add', path: '/tags/-', value: 'three' },
      { op: 'remove', path: '/tags/0' },
      { op: 'copy', from: '/nested/count', path: '/copied' },
      { op: 'move', from: '/nested/count', path: '/count' },
    ]);
    expect(result).toEqual({ title: 'Ready', tags: ['two', 'three'], nested: {}, copied: 1, count: 1 });
    expect(source).toEqual({ title: 'Draft', tags: ['one', 'two'], nested: { count: 1 } });
  });

  it('handles escaped JSON Pointer segments', () => {
    expect(
      applyJsonPatch({ 'a/b': { '~key': 1 } }, [
        { op: 'replace', path: '/a~1b/~0key', value: 2 },
      ]),
    ).toEqual({ 'a/b': { '~key': 2 } });
  });

  it('supports replacing the root document', () => {
    expect(applyJsonPatch({ old: true }, [{ op: 'replace', path: '', value: ['new'] }])).toEqual([
      'new',
    ]);
  });

  it('fails closed on missing paths, out-of-range arrays, and failed tests', () => {
    expect(() => applyJsonPatch({}, [{ op: 'remove', path: '/missing' }])).toThrow(JsonPatchError);
    expect(() => applyJsonPatch([], [{ op: 'add', path: '/2', value: true }])).toThrow(
      /out of bounds/u,
    );
    expect(() => applyJsonPatch({ ok: true }, [{ op: 'test', path: '/ok', value: false }])).toThrow(
      /Test operation failed/u,
    );
  });

  it('returns operation diagnostics from the safe API', () => {
    const result = safeApplyJsonPatch({}, [{ op: 'replace', path: '/missing', value: true }]);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toMatchObject({ operationIndex: 0, path: '/missing' });
    }
  });

  it('treats prototype-shaped keys as data without mutating prototypes', () => {
    const result = applyJsonPatch({}, [{ op: 'add', path: '/__proto__', value: { polluted: true } }]);
    expect(Object.hasOwn(result as object, '__proto__')).toBe(true);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('rejects runtime operations whose required JSON value is absent or unsafe', () => {
    expect(
      safeApplyJsonPatch({}, [{ op: 'add', path: '/missing' } as never]).success,
    ).toBe(false);
    expect(
      safeApplyJsonPatch({}, [{ op: 'add', path: '/fn', value: () => undefined } as never]).success,
    ).toBe(false);
  });
});
