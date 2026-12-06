import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { samplePayload } from './payload.js';

function roundTrips(shape: z.ZodRawShape): boolean {
  const schema = z.object(shape);
  return schema.safeParse(samplePayload(schema)).success;
}

describe('samplePayload — produces a value each type actually accepts', () => {
  it.each([
    ['string', { a: z.string() }],
    ['number', { a: z.number() }],
    ['boolean', { a: z.boolean() }],
    ['enum', { a: z.enum(['one', 'two']) }],
    ['array of string', { a: z.array(z.string()) }],
    ['array of object', { a: z.array(z.object({ b: z.number() })) }],
    ['nested object', { a: z.object({ b: z.string(), c: z.number() }) }],
    ['union', { a: z.union([z.string(), z.number()]) }],
    ['record', { a: z.record(z.string(), z.number()) }],
    ['nullable', { a: z.string().nullable() }],
    ['literal', { a: z.literal('fixed') }],
    ['unknown', { a: z.unknown() }],
    ['optional', { a: z.string().optional() }],
    ['every kind at once', {
      s: z.string(), n: z.number(), b: z.boolean(),
      e: z.enum(['x']), arr: z.array(z.number()),
      obj: z.object({ deep: z.array(z.object({ deeper: z.string() })) }),
      opt: z.number().optional(),
    }],
  ])('round-trips a %s', (_label, shape) => {
    expect(roundTrips(shape as z.ZodRawShape)).toBe(true);
  });

  it('emits a real value for a required prop, not undefined', () => {
    // The vacuity trap: a generator returning {} passes safeParse on any
    // all-optional schema, so the suite above would go green while proving
    // nothing at all.
    expect(samplePayload(z.object({ a: z.string() })).a).toBeTypeOf('string');
    expect(samplePayload(z.object({ a: z.number() })).a).toBeTypeOf('number');
  });

  it('emits a member of the enum, not an arbitrary string', () => {
    expect(samplePayload(z.object({ a: z.enum(['one', 'two']) })).a).toBe('one');
  });

  it('emits a non-empty array so element validation is actually exercised', () => {
    const value = samplePayload(z.object({ a: z.array(z.string()) })).a;
    expect(Array.isArray(value) && value.length).toBeGreaterThan(0);
  });

  it('throws on a type it cannot generate rather than emitting undefined', () => {
    // Silent undefined is how a generator degrades into a vacuous one. An
    // unsupported type must be loud so it gets added here.
    expect(() => samplePayload(z.object({ a: z.never() }))).toThrow(/cannot generate/i);
  });
});
