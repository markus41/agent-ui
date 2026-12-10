import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createUiResource, supportsMcpApps, withUiToolMetadata } from '@ahling_dev/agent-ui-mcp-apps/server';
import { callTool, readCatalogSource } from '@ahling_dev/agent-ui-core/mcp-server';
import { z } from 'zod';

const source = readCatalogSource();
const { catalog } = source;
const badgeName = 'Badge';

async function catalogTool(tool, args = {}) {
  const result = await callTool(source, tool, { name: badgeName, ...args });
  if (!result.ok) throw new Error(result.message);
  return result.payload;
}

const exampleSchema = z.object({
  presentation: z.array(z.object({ name: z.string() })).nonempty(),
  examples: z.array(z.object({ props: z.record(z.string(), z.unknown()) })).nonempty(),
});
const badgeEntry = catalog.components.find(component => component.name === badgeName);
function badgeChoices(field) {
  const choices = badgeEntry?.properties.find(property => property.name === field)?.choices;
  return z.array(z.string()).nonempty().parse(choices);
}
const presentationNames = exampleSchema.parse(await catalogTool('get_component_examples')).presentation
  .map(option => option.name);

async function badgeResult({ label, presentation, tone, variant }) {
  const base = presentation === undefined ? { tone: 'neutral', variant: 'subtle', state: 'ready' }
    : exampleSchema.parse(await catalogTool('get_component_examples', { presentation })).examples[0].props;
  const structuredContent = { ...base, label, state: 'ready' };
  if (tone !== undefined) structuredContent.tone = tone;
  if (variant !== undefined) structuredContent.variant = variant;
  const validation = await catalogTool('validate_props', { props: structuredContent });
  if (!validation.valid) {
    return { isError: true, content: [{ type: 'text', text: 'The selected Badge presentation does not accept those props.' }] };
  }
  return { content: [{ type: 'text', text: label }], structuredContent };
}

async function loadBadge(directory) {
  const manifest = z.object({
    catalogId: z.literal(catalog.catalogId),
    packageVersion: z.literal(catalog.packageVersion),
    widgets: z.array(z.object({
      component: z.string(),
      file: z.string().regex(/^[a-z0-9-]+\.html$/u),
      resource: z.object({
        uri: z.string(), name: z.string(), description: z.string().optional(), mimeType: z.literal(RESOURCE_MIME_TYPE),
        _meta: z.object({ ui: z.object({ prefersBorder: z.boolean().optional() }) }).optional(),
      }),
    })),
  }).parse(JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8')));
  const badge = manifest.widgets.find(widget => widget.component === badgeName);
  if (!badge) throw new Error('The artifact directory has no Badge widget. Run pnpm build:widgets.');
  return createUiResource({
    uri: badge.resource.uri,
    name: badge.resource.name,
    description: badge.resource.description,
    text: await readFile(join(directory, badge.file), 'utf8'),
    prefersBorder: badge.resource._meta?.ui.prefersBorder,
  });
}

const directory = process.argv[2];
if (!directory) throw new Error('Pass the Agent UI Kit artifacts/widgets directory.');
const publishUi = process.argv.slice(3).includes('--publish-ui');
const { resource, content } = await loadBadge(directory);
const server = new McpServer({ name: 'agent-ui-kit-badge', version: catalog.packageVersion });

const view = registerAppResource(server, resource.name, resource.uri, resource, async () => ({ contents: [content] }));
view.disable();

const tool = server.registerTool('show_status_badge', {
  description: 'Show a short status. Select a named Badge presentation or specify its visual style directly.',
  inputSchema: z.strictObject({
    label: z.string().trim().min(1).max(40),
    presentation: z.enum(presentationNames).optional(),
    tone: z.enum(badgeChoices('tone')).optional(),
    variant: z.enum(badgeChoices('variant')).optional(),
  }),
}, badgeResult);

server.server.oninitialized = () => {
  if (!publishUi && !supportsMcpApps(server.server.getClientCapabilities())) return;
  view.enable();
  tool.update({ _meta: withUiToolMetadata({}, resource.uri, ['model'])._meta });
};

await server.connect(new StdioServerTransport());
