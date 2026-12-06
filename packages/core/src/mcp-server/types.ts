/**
 * Shared tool-protocol types, split out of `tools.ts` so every tool module —
 * `tools.ts` itself, `recipes.ts`, `scaffolding.ts`, `validation.ts`,
 * `theming.ts`, `embed.ts` — can depend on the shape without depending on
 * each other. `tools.ts` still re-exports these so nothing outside this
 * directory needs to know the split happened.
 */

export type JsonObject = { readonly [key: string]: unknown };

export interface ToolDefinition {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: JsonObject;
  readonly outputSchema: JsonObject;
}

export type ToolOutcome =
  | { readonly ok: true; readonly payload: JsonObject }
  /**
   * `invalidParams` separates the two failures a caller must handle
   * differently: a malformed call is a JSON-RPC `-32602` (the request was
   * wrong), while "no entry is called that" is a successful call with an
   * error result (the request was well formed and the answer is no). Folding
   * the second into a protocol error would tell an agent its client is broken
   * when it only mistyped a tag.
   */
  | { readonly ok: false; readonly message: string; readonly invalidParams: boolean };

export function readString(args: JsonObject, key: string): string | undefined {
  const value = args[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}
