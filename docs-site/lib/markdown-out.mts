/**
 * Markdown twins of the catalog pages, for coding agents.
 *
 * Every component page has a `.md` beside its `.html` carrying the same
 * facts in the form an agent reads best: one heading per concern, tables
 * for props and events, fenced code for the three usage snippets. The site
 * root's llms.txt and llms-full.txt are assembled from these files, so the
 * HTML a person reads and the Markdown an agent reads come from one model.
 */

import type { CatalogComponentRecord } from '../../packages/core/src/mcp-server/catalog-document.ts';
import { htmlSnippet, controlledSnippet } from './pages.mts';

function cell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function table(headers, rows) {
  if (rows.length === 0) return '_None._\n';
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`),
    '',
  ].join('\n');
}

function fence(lang, code) {
  return `\`\`\`${lang}\n${code}\n\`\`\`\n`;
}

/** The Markdown twin of one component page. */
export function componentMarkdown(component, model, links) {
  const lines = [];
  lines.push(`# ${component.name} (\`${component.tagName}\`)`, '');
  lines.push(`> Package: \`@ahling_dev/agent-ui-core@${model.packageVersion}\` · catalog \`${model.catalogId}\` (schema ${model.schemaVersion}) · status: ${component.status ?? 'stable'}${component.deprecated ? ` · deprecated since ${component.deprecated.since}, replaced by ${component.deprecated.replacedBy}, removed after ${component.deprecated.removeAfter}` : ''}`);
  lines.push(`> Page: ${links.html} · Playground: ${links.playground} · Schema: ${links.catalogJson} (entry \`${component.name}\`)`, '');
  lines.push(component.description, '');

  if (component.whenToUse || component.doNotUse || (component.alternatives ?? []).length) {
    lines.push('## Choosing this component', '');
    if (component.whenToUse) lines.push(`- **Use it when:** ${component.whenToUse}`);
    if (component.doNotUse) lines.push(`- **Do not use it when:** ${component.doNotUse}`);
    if ((component.alternatives ?? []).length) lines.push(`- **Alternatives:** ${component.alternatives.map((a) => `\`${a}\``).join(', ')}`);
    lines.push('');
  }

  lines.push('## Usage', '');
  lines.push('Import the token stylesheet once, then the component module. Components read only `--aui-*` custom properties and fall back to literal values without it.', '');
  lines.push('### Controlled (HTML and typed properties)', '');
  lines.push(fence('html', `<link rel="stylesheet" href="node_modules/@ahling_dev/agent-ui-tokens/root.css">\n${htmlSnippet(component)}`));
  lines.push('### Declarative (A2UI)', '');
  lines.push(`The A2UI component name is \`${component.name}\`; props carry the same names and schema as the properties below. See the A2UI docs for the payload envelope.`, '');
  lines.push('### Effect host', '', fence('ts', controlledSnippet(component)));

  lines.push('## Properties', '');
  lines.push(table(
    ['Property', 'Attribute', 'Type', 'Required', 'Description'],
    component.properties.map((p) => [`\`${p.name}\``, p.attribute ? `\`${p.attribute}\`` : (p.kind === 'json' ? 'property only (JSON)' : ''), `\`${p.type}\``, p.required ? 'yes' : 'no', p.description]),
  ));

  lines.push('## Events', '');
  lines.push(table(
    ['Event', 'Browser name', 'Detail', 'Description'],
    (component.events ?? []).map((e) => [`\`${e.name}\``, `\`${e.browserName}\``, (e.detail ?? []).map((d) => `\`${d.name}\`: \`${d.type}\``).join(', '), e.description]),
  ));

  lines.push('## Parts (`::part()`)', '');
  lines.push((component.parts ?? []).length ? (component.parts.map((p) => `- \`${p}\``).join('\n') + '\n') : '_None._\n');

  lines.push('## Designed states', '');
  lines.push('Every component renders these; set `state` to one of them. The copy is the component\'s own.', '');
  lines.push(table(
    ['State', 'Title', 'Detail', 'Action'],
    Object.entries<CatalogComponentRecord['states'][string]>(component.states ?? {}).map(([state, copy]) => [`\`${state}\``, copy?.title ?? '', copy?.detail ?? '', copy?.action ?? '']),
  ));

  if (component.personalization && Object.keys(component.personalization).length) {
    lines.push('## Personalization', '');
    lines.push(fence('json', JSON.stringify(component.personalization, null, 2)));
  }

  lines.push('## Machine surfaces', '');
  lines.push(`- Catalog entry with JSON schema: ${links.catalogJson}`);
  lines.push(`- Custom elements manifest: ${links.customElements}`);
  lines.push(`- Module: \`@ahling_dev/agent-ui-core/components/${component.tagName.replace(/^aui-/, '')}\` (\`${component.modulePath}\`)`);
  lines.push('');
  return lines.join('\n');
}

/** The Markdown twin of the catalog index. */
export function catalogIndexMarkdown(model, hrefFor) {
  const lines = [`# Component catalog (${model.components.length})`, ''];
  lines.push(`> \`@ahling_dev/agent-ui-core@${model.packageVersion}\` · catalog \`${model.catalogId}\` · schema ${model.schemaVersion}. Each entry has a Markdown page (facts and usage) beside its HTML page (live example and controls).`, '');
  const groups = model.categories ?? [{ label: 'Components', blurb: '', components: model.components }];
  for (const group of groups) {
    lines.push(`## ${group.label} (${group.components.length})`, '');
    if (group.blurb) lines.push(group.blurb, '');
    lines.push('| Component | Tag | Status | Summary |', '| --- | --- | --- | --- |');
    for (const c of group.components) {
      lines.push(`| [${c.name}](${hrefFor(c).replace(/\.html$/, '.md')}) | \`${c.tagName}\` | ${c.status ?? 'stable'} | ${cell(String(c.description).split(/(?<=\.)\s/)[0])} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** The Markdown twin of the tokens page: every token and its default. */
export function tokensMarkdown(defaults, model) {
  const lines = ['# Design tokens (`--aui-*`)', ''];
  lines.push(`> \`@ahling_dev/agent-ui-tokens@${model.packageVersion}\`. Import \`root.css\` once; override on a boundary element, never on \`:root\` alone. Every component call site carries a literal fallback equal to the default below.`, '');
  lines.push('| Token | Default |', '| --- | --- |');
  for (const [name, value] of Object.entries(defaults)) lines.push(`| \`${name}\` | \`${cell(value)}\` |`);
  lines.push('');
  return lines.join('\n');
}
