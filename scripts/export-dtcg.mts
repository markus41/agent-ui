#!/usr/bin/env node
/** DTCG 2025.10 static interchange; CSS and TOKEN_DEFAULTS remain authoritative. */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { TOKEN_DEFAULTS } from '../packages/tokens/src/contract.ts';

const extension = 'com.markus41.css';
const spec = 'https://www.designtokens.org/tr/2025.10/format/';
const nameOf = (name) => name.replace(/^--aui-/, '');

function literal(name, value) {
  if (/^#[0-9a-f]{6}$/i.test(value)) {
    return { $type: 'color', $value: { colorSpace: 'srgb', components: [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255), alpha: 1 } };
  }
  const rgba = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/.exec(value);
  if (rgba) return { $type: 'color', $value: { colorSpace: 'srgb', components: rgba.slice(1, 4).map((v) => Number(v) / 255), alpha: Number(rgba[4]) } };
  const dimension = /^(-?[\d.]+)(px|rem)$/.exec(value);
  if (dimension) return { $type: 'dimension', $value: { value: Number(dimension[1]), unit: dimension[2] } };
  const duration = /^([\d.]+)(ms|s)$/.exec(value);
  if (duration) return { $type: 'duration', $value: { value: Number(duration[1]), unit: duration[2] } };
  if (/^-?[\d.]+$/.test(value)) return { $type: name.startsWith('--aui-weight-') ? 'fontWeight' : 'number', $value: Number(value) };
  const bezier = /^cubic-bezier\(([^)]+)\)$/.exec(value);
  if (bezier) return { $type: 'cubicBezier', $value: bezier[1].split(',').map(Number) };
  if (name.startsWith('--aui-font-')) return { $type: 'fontFamily', $value: value.split(',').map((v) => v.trim().replace(/^['"]|['"]$/g, '')) };
  return undefined;
}

export async function exportDtcg() {
  const css = (await readFile(new URL('../packages/tokens/src/root.css', import.meta.url), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  const document = {
    $description: 'Generated static token contexts. Do not edit: TOKEN_DEFAULTS and root.css own these values.',
    $extensions: { [extension]: { specification: spec, contexts: ['default', 'light', 'dark', 'truedark'], density: 1, textScale: 1, limitations: 'Static named themes only. No runtime accent, brand-strength, host inheritance, media preferences, or adapter evaluation. Unrepresentable CSS is listed per context; it is not exported as a fake token type.' } },
  };
  for (const context of ['default', 'light', 'dark', 'truedark']) {
    const values = { ...TOKEN_DEFAULTS };
    if (context !== 'default') {
      const block = new RegExp(`\\[data-theme='${context}'\\]\\s*\\{([^}]+)\\}`, 'g');
      for (const match of css.matchAll(block)) {
        for (const declaration of match[1].matchAll(/(--aui-[\w-]+)\s*:\s*([^;]+);/g)) {
          if (!(declaration[1] in values)) throw new Error(`Ungoverned token: ${declaration[1]}`);
          values[declaration[1]] = declaration[2].trim();
        }
      }
    }
    const omitted = {};
    const tokens = {};
    const resolving = new Set();
    function convert(name) {
      if (tokens[nameOf(name)]) return tokens[nameOf(name)];
      if (resolving.has(name)) throw new Error(`Circular token alias: ${name}`);
      const source = values[name];
      if (source === undefined) return undefined;
      resolving.add(name);
      let token: (ReturnType<typeof literal> & { $extensions?: unknown }) | undefined = literal(name, source);
      let projection;
      const alias = /^var\((--aui-[\w-]+)(?:,\s*[^)]+)?\)$/.exec(source);
      if (!token && alias) {
        const target = convert(alias[1]);
        if (target) token = { $type: target.$type, $value: `{${context}.${nameOf(alias[1])}}` };
      }
      // These two governed multipliers have explicit default snapshot values.
      const scaled = /^calc\(([\d.]+)(px|rem) \* var\((--aui-(?:density|text-scale)), 1\)\)$/.exec(source);
      if (!token && scaled) {
        token = literal(name, `${Number(scaled[1]) * Number(values[scaled[3]])}${scaled[2]}`);
        projection = 'Default multiplier snapshot; CSS expression is preserved as metadata.';
      }
      resolving.delete(name);
      if (token) {
        token.$extensions = { [extension]: { property: name, source, ...(projection ? { projection } : {}) } };
        tokens[nameOf(name)] = token;
      } else omitted[name] = source;
      return token;
    }
    for (const name of Object.keys(values).sort()) convert(name);
    document[context] = {
      $extensions: { [extension]: { selector: context === 'default' ? ':root, [data-theme]' : `[data-theme='${context}']`, omitted: Object.fromEntries(Object.entries(omitted).sort(([a], [b]) => a.localeCompare(b, 'en'))) } },
      ...Object.fromEntries(Object.entries(tokens).sort(([a], [b]) => a.localeCompare(b, 'en'))),
    };
  }
  return document;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length > 1 || args[0]?.startsWith('-')) {
    console.error('Usage: node scripts/export-dtcg.mts [output.tokens.json]');
    process.exitCode = 2;
  } else {
    const json = `${JSON.stringify(await exportDtcg(), null, 2)}\n`;
    if (args[0]) await writeFile(args[0], json);
    else process.stdout.write(json);
  }
}
