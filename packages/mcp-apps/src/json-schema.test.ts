import { describe, expect, it } from 'vitest';
import { compileJsonSchema } from './json-schema.js';
import { ProtocolError, type JsonObject } from './types.js';

describe('compileJsonSchema — oneOf / anyOf', () => {
  it('oneOf matches when exactly one subschema matches', () => {
    const validate = compileJsonSchema(
      { oneOf: [{ type: 'string' }, { type: 'number' }] },
      'schema',
    );
    expect(validate('a string')).toBeNull();
    expect(validate(42)).toBeNull();
  });

  it('oneOf rejects a value matching zero subschemas', () => {
    const validate = compileJsonSchema(
      { oneOf: [{ type: 'string' }, { type: 'number' }] },
      'schema',
    );
    expect(validate(true)).toMatch(/oneOf must match exactly one subschema/);
  });

  it('oneOf rejects a value matching more than one subschema', () => {
    const validate = compileJsonSchema(
      { oneOf: [{ type: 'number' }, { minimum: 0 }] },
      'schema',
    );
    expect(validate(5)).toMatch(/oneOf must match exactly one subschema/);
  });

  it('anyOf matches when at least one subschema matches', () => {
    const validate = compileJsonSchema(
      { anyOf: [{ type: 'string' }, { type: 'number' }] },
      'schema',
    );
    expect(validate('a string')).toBeNull();
    expect(validate(42)).toBeNull();
  });

  it('anyOf rejects a value matching zero subschemas', () => {
    const validate = compileJsonSchema(
      { anyOf: [{ type: 'string' }, { type: 'number' }] },
      'schema',
    );
    expect(validate(true)).toMatch(/anyOf must match at least one subschema/);
  });

  it('rejects an empty oneOf/anyOf array', () => {
    expect(() => compileJsonSchema({ oneOf: [] }, 'schema')).toThrow(ProtocolError);
    expect(() => compileJsonSchema({ anyOf: [] }, 'schema')).toThrow(ProtocolError);
  });

  it('rejects a non-array oneOf/anyOf', () => {
    expect(() => compileJsonSchema({ oneOf: { type: 'string' } } as unknown as JsonObject, 'schema'))
      .toThrow(ProtocolError);
  });

  it('rejects more than 16 subschemas', () => {
    const branches = Array.from({ length: 17 }, () => ({ type: 'string' }));
    expect(() => compileJsonSchema({ oneOf: branches }, 'schema')).toThrow(/at most 16/);
  });

  it('accepts exactly 16 subschemas', () => {
    const branches = Array.from({ length: 16 }, (_unused, index) => ({ const: index }));
    const validate = compileJsonSchema({ oneOf: branches }, 'schema');
    expect(validate(5)).toBeNull();
  });

  it('rejects a non-object subschema entry', () => {
    expect(() => compileJsonSchema({ oneOf: [{ type: 'string' }, 'nope'] } as unknown as JsonObject, 'schema'))
      .toThrow(ProtocolError);
  });

  it('counts oneOf/anyOf nesting toward the schema depth cap', () => {
    let schema: JsonObject = { type: 'string' };
    for (let level = 0; level < 40; level += 1) {
      schema = { oneOf: [schema] };
    }
    expect(() => compileJsonSchema(schema, 'schema')).toThrow(/maximum JSON Schema nesting depth/);
  });
});

describe('compileJsonSchema — format', () => {
  it('accepts a valid absolute URI and rejects a relative one', () => {
    const validate = compileJsonSchema({ type: 'string', format: 'uri' }, 'schema');
    expect(validate('https://example.com/path')).toBeNull();
    expect(validate('/relative/path')).toMatch(/must be an absolute URI/);
  });

  it('accepts a valid RFC 3339 date-time and rejects malformed or impossible dates', () => {
    const validate = compileJsonSchema({ type: 'string', format: 'date-time' }, 'schema');
    expect(validate('2026-01-26T12:30:00Z')).toBeNull();
    expect(validate('2026-01-26T12:30:00.123+02:00')).toBeNull();
    expect(validate('not-a-date')).toMatch(/RFC 3339 date-time/);
    expect(validate('2026-13-01T00:00:00Z')).toMatch(/RFC 3339 date-time/);
    expect(validate('2026-02-30T00:00:00Z')).toMatch(/RFC 3339 date-time/);
  });

  it('accepts a conservative valid email and rejects malformed ones', () => {
    const validate = compileJsonSchema({ type: 'string', format: 'email' }, 'schema');
    expect(validate('user@example.com')).toBeNull();
    expect(validate('not-an-email')).toMatch(/valid email address/);
    expect(validate('user@@example.com')).toMatch(/valid email address/);
  });

  it('only applies format when the runtime value is actually a string', () => {
    const validate = compileJsonSchema({ format: 'email' }, 'schema');
    expect(validate(42)).toBeNull();
  });

  it('rejects an unknown format at compile time like any other unsupported keyword', () => {
    expect(() => compileJsonSchema({ type: 'string', format: 'hostname' }, 'schema')).toThrow(ProtocolError);
  });

  it('rejects a non-string format value', () => {
    expect(() => compileJsonSchema({ format: 7 } as unknown as JsonObject, 'schema')).toThrow(ProtocolError);
  });
});

describe('compileJsonSchema — $ref', () => {
  it('resolves #/definitions/<name> against the root schema', () => {
    const validate = compileJsonSchema(
      {
        type: 'object',
        properties: { child: { $ref: '#/definitions/Named' } },
        required: ['child'],
        definitions: { Named: { type: 'string', minLength: 1 } },
      },
      'schema',
    );
    expect(validate({ child: 'ok' })).toBeNull();
    expect(validate({ child: '' })).toMatch(/too short/);
  });

  it('resolves #/$defs/<name> against the root schema', () => {
    const validate = compileJsonSchema(
      {
        type: 'object',
        properties: { child: { $ref: '#/$defs/Named' } },
        required: ['child'],
        $defs: { Named: { type: 'number' } },
      },
      'schema',
    );
    expect(validate({ child: 5 })).toBeNull();
    expect(validate({ child: 'nope' })).toMatch(/must be number/);
  });

  it('rejects a $ref pointer outside the supported subset', () => {
    expect(() => compileJsonSchema(
      { $ref: 'https://example.com/schema.json', definitions: {} },
      'schema',
    )).toThrow(ProtocolError);
    expect(() => compileJsonSchema(
      { $ref: '#/properties/foo', definitions: {} },
      'schema',
    )).toThrow(ProtocolError);
  });

  it('rejects a $ref to a missing definition', () => {
    expect(() => compileJsonSchema(
      { $ref: '#/definitions/Missing', definitions: { Other: { type: 'string' } } },
      'schema',
    )).toThrow(/was not found/);
  });

  it('rejects $ref combined with other validation keywords', () => {
    expect(() => compileJsonSchema(
      { $ref: '#/definitions/Named', type: 'string', definitions: { Named: { type: 'string' } } },
      'schema',
    )).toThrow(/must not be combined/);
  });

  it('allows $ref combined with annotation keywords', () => {
    const validate = compileJsonSchema(
      {
        $ref: '#/definitions/Named',
        description: 'a named value',
        definitions: { Named: { type: 'string' } },
      },
      'schema',
    );
    expect(validate('ok')).toBeNull();
  });

  it('rejects a malformed definitions/$defs container', () => {
    expect(() => compileJsonSchema(
      { $ref: '#/definitions/Named', definitions: { Named: 'not-a-schema' } } as unknown as JsonObject,
      'schema',
    )).toThrow(ProtocolError);
    expect(() => compileJsonSchema(
      { definitions: 'not-an-object' } as unknown as JsonObject,
      'schema',
    )).toThrow(ProtocolError);
  });

  it('lets zod/typebox-shaped $ref indirection compile: a shared subschema referenced twice', () => {
    const validate = compileJsonSchema(
      {
        type: 'object',
        properties: {
          from: { $ref: '#/$defs/Point' },
          to: { $ref: '#/$defs/Point' },
        },
        required: ['from', 'to'],
        $defs: {
          Point: {
            type: 'object',
            properties: { x: { type: 'number' }, y: { type: 'number' } },
            required: ['x', 'y'],
          },
        },
      },
      'schema',
    );
    expect(validate({ from: { x: 0, y: 0 }, to: { x: 1, y: 1 } })).toBeNull();
    expect(validate({ from: { x: 0, y: 0 }, to: { x: 1 } })).toMatch(/y is required/);
  });

  it('rejects a directly cyclic $ref instead of recursing forever', () => {
    const schema = {
      $ref: '#/$defs/Loop',
      $defs: { Loop: { $ref: '#/$defs/Loop' } },
    };
    expect(() => compileJsonSchema(schema, 'schema')).toThrow(/maximum JSON Schema nesting depth/);
  });

  it('rejects a mutually cyclic $ref chain instead of recursing forever', () => {
    const schema = {
      $ref: '#/$defs/A',
      $defs: {
        A: { $ref: '#/$defs/B' },
        B: { $ref: '#/$defs/A' },
      },
    };
    expect(() => compileJsonSchema(schema, 'schema')).toThrow(/maximum JSON Schema nesting depth/);
  });

  it('rejects a genuinely self-referential (tree/list-shaped) $ref with a clear depth-cap error, not a hang or crash', () => {
    // Eager compilation cannot fully expand a truly self-referential schema (the classic
    // zod `z.lazy()` linked-list/tree shape); the depth cap turns that into a bounded,
    // predictable ProtocolError instead of unbounded recursion or a stack overflow.
    const schema: JsonObject = {
      $ref: '#/$defs/Node',
      $defs: {
        Node: {
          type: 'object',
          properties: {
            value: { type: 'number' },
            next: { oneOf: [{ $ref: '#/$defs/Node' }, { type: 'null' }] },
          },
          required: ['value'],
        },
      },
    };
    expect(() => compileJsonSchema(schema, 'schema')).toThrow(/maximum JSON Schema nesting depth/);
  });
});

describe('compileJsonSchema — hostile inputs', () => {
  it('rejects deeply nested plain object schemas instead of overflowing the stack', () => {
    let schema: JsonObject = { type: 'string' };
    for (let level = 0; level < 200; level += 1) {
      schema = { type: 'object', properties: { child: schema } };
    }
    expect(() => compileJsonSchema(schema, 'schema')).toThrow(/maximum JSON Schema nesting depth/);
  });

  it('rejects a huge oneOf array without hanging', () => {
    const branches = Array.from({ length: 100_000 }, () => ({ type: 'string' }));
    expect(() => compileJsonSchema({ oneOf: branches }, 'schema')).toThrow(/at most 16/);
  });

  it('rejects an unsupported keyword found alongside a valid one, still allowlist-style', () => {
    expect(() => compileJsonSchema(
      { type: 'string', patternProperties: {} } as unknown as JsonObject,
      'schema',
    )).toThrow(/unsupported JSON Schema keyword/);
  });
});
