import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { callTool, readCatalogSource } from '@ahling_dev/agent-ui-core/mcp-server';
import { createUiResource, supportsMcpApps, withUiToolMetadata } from '@ahling_dev/agent-ui-mcp-apps/server';
import { z } from 'zod';
import { queueContent, reviews, teams } from './reviews.mjs';
import { reviewQueueView, views, widgetFor } from './views.mjs';
import { catalogPreviewViews } from './catalog-views.mjs';
import { catalogPreviewDocument } from './catalog-preview-document.mjs';
import { embeddedWorkdayView, workdayPanes, workdayPaneTool, workdayResponse } from './embedded-workday.mjs';
import { recipeViews } from './recipe-views.mjs';

const directory = process.argv[2];
if (!directory) throw new Error('Pass the Agent UI Kit artifacts/widgets directory.');

const source = readCatalogSource();
const { catalog } = source;
const server = new McpServer({ name: 'agent-ui-kit-review-workspace', version: catalog.packageVersion });
const readOnly = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const teamInput = z.enum(Object.keys(teams));
const workdayInput = z.enum(workdayPanes.map(({ id }) => id));
const inputSchemas = {
  workday: z.strictObject({ pane: workdayInput.default('inbox') }),
  none: z.strictObject({}),
  team: z.strictObject({ team: teamInput }),
  optionalTeam: z.strictObject({ team: teamInput.optional() }),
  review: z.strictObject({ review: z.enum(Object.keys(reviews)) }),
  query: z.strictObject({ query: z.string().trim().min(1).max(80) }),
};

const artifactSchema = z.object({
  id: z.string(),
  file: z.string().regex(/^[a-z0-9-]+\.html$/u),
  component: z.string().optional(),
  recipe: z.string().optional(),
  variant: z.string().optional(),
  resource: z.object({
    uri: z.string(),
    name: z.string(),
    description: z.string().optional(),
    mimeType: z.literal(RESOURCE_MIME_TYPE),
    _meta: z.object({ ui: z.object({ prefersBorder: z.boolean().optional() }) }).optional(),
  }),
});

const manifestSchema = z.object({
  schemaVersion: z.literal(1),
  catalogId: z.literal(catalog.catalogId),
  packageVersion: z.literal(catalog.packageVersion),
  widgets: z.array(artifactSchema),
});

const manifest = manifestSchema.parse(JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8')));

function registerView(widget, previewTag) {
  const resource = widget.resource;
  const registration = registerAppResource(server, resource.name, resource.uri, resource, async () => {
    const html = await readFile(join(directory, widget.sourceFile ?? widget.file), 'utf8');
    const { content } = createUiResource({
      uri: resource.uri,
      name: resource.name,
      description: resource.description,
      prefersBorder: resource._meta?.ui.prefersBorder,
      text: previewTag ? catalogPreviewDocument(html, previewTag) : html,
    });
    return { contents: [content] };
  });
  registration.disable();
  return { registration, uri: resource.uri };
}

function findWidget(view) {
  const widget = widgetFor(manifest.widgets, view);
  if (!widget) throw new Error(`The manifest is missing ${view.title}. Run pnpm build:widgets.`);
  return widget;
}

function toolResult({ text, props }) {
  return { content: [{ type: 'text', text }], structuredContent: props };
}

async function catalogResult(view, arguments_) {
  const { text, props } = view.answer(arguments_);
  if (!('component' in view)) return toolResult({ text, props });
  const candidate = { state: 'ready', ...props };
  const checked = await callTool(source, 'validate_props', { name: view.component, props: candidate });
  if (!checked.ok || !checked.payload.valid) {
    return { isError: true, content: [{ type: 'text', text: `Unable to render ${view.component} with the installed catalog.\n${text}` }] };
  }
  return toolResult({ text, props: candidate });
}

function registerCatalogTool(view) {
  const widget = findWidget(view);
  const { registration, uri } = registerView(widget, view.previewTag);
  const tool = server.registerTool(view.name, {
    description: view.description,
    inputSchema: inputSchemas[view.input],
    annotations: readOnly,
  }, args => catalogResult(view, args));
  return { registration, uri, tool };
}

const catalogTools = [
  ...views,
  ...recipeViews(source.recipes?.recipes ?? []),
  ...catalogPreviewViews(catalog, manifest.widgets),
].map(registerCatalogTool);
const queueWidget = findWidget(reviewQueueView);
const queueView = registerView(queueWidget);
const showQueue = server.registerTool(reviewQueueView.name, {
  description: reviewQueueView.description,
  inputSchema: z.strictObject({
    team: teamInput.default('operations'),
    layout: z.literal(reviewQueueView.variant).default(reviewQueueView.variant),
  }),
  annotations: readOnly,
}, args => toolResult(reviewQueueView.answer(args)));

const queueAction = server.registerTool('get_review_queue_count', {
  description: 'Read the count for the team selected in the review queue.',
  inputSchema: z.strictObject({ team: teamInput }),
  annotations: readOnly,
  _meta: withUiToolMetadata({}, queueView.uri, ['app'])._meta,
}, ({ team }) => toolResult(queueContent(team)));
queueAction.disable();

const workdayAction = server.registerTool(workdayPaneTool, {
  description: 'Read one section of the Dispatch workday after a person selects it.',
  inputSchema: z.strictObject({ pane: workdayInput }),
  annotations: readOnly,
  _meta: withUiToolMetadata({}, findWidget(embeddedWorkdayView).resource.uri, ['app'])._meta,
}, args => toolResult(workdayResponse(args)));
workdayAction.disable();

server.server.oninitialized = () => {
  if (!supportsMcpApps(server.server.getClientCapabilities())) return;
  const tools = [...catalogTools, { ...queueView, tool: showQueue }];
  for (const { registration, uri, tool } of tools) {
    registration.enable();
    tool.update({ _meta: withUiToolMetadata({}, uri, ['model'])._meta });
  }
  queueAction.enable();
  workdayAction.enable();
};

await server.connect(new StdioServerTransport());
