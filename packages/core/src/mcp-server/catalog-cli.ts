#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import type { JsonObject, ToolOutcome } from './tools.js';

// Explicit capability boundary: adding an MCP write tool must never silently
// make it available through this read-only terminal interface.
const READ_TOOLS = new Set([
  'list_components', 'search_components', 'get_component_schema', 'get_component_examples',
  'get_tokens', 'list_recipes', 'get_recipe', 'search_recipes', 'render_recipe',
  'prepare_surface', 'generate_usage', 'validate_props', 'validate_a2ui_payload',
  'theme_overrides', 'contrast_check', 'widget_resource_metadata',
]);
class UsageError extends Error {}

function object(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function request(value: unknown): { name: string; arguments: JsonObject } {
  if (!object(value) || typeof value['name'] !== 'string' || !READ_TOOLS.has(value['name'])) {
    throw new UsageError('Pass a supported read tool name; use tools to list commands.');
  }
  const args = value['arguments'] === undefined ? {} : value['arguments'];
  if (!object(args)) throw new UsageError('Tool arguments must be a JSON object.');
  return { name: value['name'], arguments: args };
}

function json(text: string): unknown {
  try { return JSON.parse(text) as unknown; }
  catch { throw new UsageError('Input must be valid JSON.'); }
}

function status(outcome: ToolOutcome): number {
  if (!outcome.ok) return outcome.invalidParams ? 2 : 1;
  return outcome.payload['valid'] === false ? 1 : 0;
}

const argv = process.argv.slice(2);
const human = argv[0] === '--human';
if (human || argv[0] === '--json') argv.shift();

try {
  const [command, input] = argv;
  if (argv.length > 2) throw new UsageError('Expected one command and one JSON argument (or - for stdin).');
  if (!command || command === '--help' || command === 'help') {
    process.stdout.write(`agent-ui-kit [--json|--human] <tool> [JSON|-]\nagent-ui-kit [--json|--human] batch <JSON-array|->\nagent-ui-kit [--json|--human] tools\n\nOffline catalog guidance. JSON is the default. Tool names and arguments match MCP.\nExit codes: 0 success; 1 tool/validation failure; 2 invalid invocation; 3 runtime failure.\n`);
  } else if (command === 'tools') {
    if (input !== undefined) throw new UsageError('tools takes no arguments.');
    const { CATALOG_TOOLS } = await import('./tools.js');
    const definitions = CATALOG_TOOLS.filter((tool) => READ_TOOLS.has(tool.name));
    process.stdout.write(human
      ? `${definitions.map((tool) => `${tool.name}\t${tool.description}`).join('\n')}\n`
      : `${JSON.stringify({ tools: definitions })}\n`);
  } else {
    const parsed = input === undefined ? {} : json(input === '-' ? readFileSync(0, 'utf8') : input);
    if (command === 'batch' && (!Array.isArray(parsed) || parsed.length === 0)) {
      throw new UsageError('batch requires a non-empty JSON array of { name, arguments } requests.');
    }
    // Validate the entire batch before executing any handler.
    const requests = command === 'batch'
      ? (parsed as unknown[]).map(request)
      : [request({ name: command, arguments: parsed })];
    const { readCatalogSource } = await import('./source.js');
    const { callTool } = await import('./tools.js');
    const source = readCatalogSource();
    const results: ToolOutcome[] = [];
    for (const item of requests) results.push(await callTool(source, item.name, item.arguments));
    process.exitCode = results.reduce((code, outcome) => Math.max(code, status(outcome)), 0);
    const output = command === 'batch' ? results : results[0];
    process.stdout.write(`${JSON.stringify(output, null, human ? 2 : undefined)}\n`);
  }
} catch (error) {
  const code = error instanceof UsageError ? 2 : 3;
  const message = error instanceof UsageError ? error.message : 'Catalog execution failed. Check the installed package artifacts and required companion packages.';
  process.stdout.write(`${JSON.stringify({ ok: false, error: { code: code === 2 ? 'invalid_input' : 'runtime_failure', message } })}\n`);
  process.exitCode = code;
}
