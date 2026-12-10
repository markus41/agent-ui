import {
  MCP_APP_MIME_TYPE,
  ProtocolError,
  createUiToolMetadata,
  validateUiUri,
} from '@ahling_dev/agent-ui-mcp-apps';
import { catalogComponentDirectory, summarize, WIDGET_URI_PREFIX } from './catalog-document.js';
import { findComponent } from './lookup.js';
import { readString, type JsonObject, type ToolDefinition, type ToolOutcome } from './types.js';
import type { CatalogSource } from './source.js';

/**
 * `widget_resource_metadata`: the `ui://` resource descriptor and tool
 * `_meta` an MCP Apps host needs to embed one catalog entry, produced through
 * `@ahling_dev/agent-ui-mcp-apps`'s own helpers — already a static dependency
 * of this package (the surface-shell embedded bridge is `McpAppBridge`
 * underneath) — rather than a hand-shaped object this file could drift from
 * the real protocol validation.
 *
 * This answers the ADDRESS a host resolves a widget through, not the widget's
 * bytes: building the actual `text/html;profile=mcp-app` document is
 * `components/surface-shell/embedded/build-widget.ts`'s job at BUILD time,
 * bundled per the embedded delivery mode. A read-only catalog tool has
 * nothing further to say about bytes it did not build.
 */

export const EMBED_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'widget_resource_metadata',
    title: 'Get the ui:// resource metadata for one entry',
    description:
      'Describe the widget resource emitted by build:widgets and the matching MCP Apps tool metadata. The producer must serve the HTML. Optionally pass "uri" for a custom resource address.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The entry name, e.g. "ToolCallCard".' },
        tag: { type: 'string', description: 'The custom-element tag, e.g. "aui-tool-call-card".' },
        uri: { type: 'string', description: 'A custom ui:// resource address. Defaults to the widget build address.' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        tag: { type: 'string' },
        resource: { type: 'object' },
        toolMeta: { type: 'object' },
      },
      required: ['tag', 'resource', 'toolMeta'],
    },
  },
];

function widgetResourceMetadata(source: CatalogSource, args: JsonObject): ToolOutcome {
  const selector = readString(args, 'tag') ?? readString(args, 'name');
  if (!selector) {
    return {
      ok: false,
      invalidParams: true,
      message: 'Pass either "tag" (e.g. "aui-tool-call-card") or "name" (e.g. "ToolCallCard").',
    };
  }
  const component = findComponent(source.catalog.components, selector);
  if (!component) {
    return {
      ok: false,
      invalidParams: false,
      message: `No catalog entry matches "${selector}". Call list_components or search_components to find the right tag.`,
    };
  }
  const requestedUri = readString(args, 'uri');
  const directory = catalogComponentDirectory(component);
  if (!requestedUri && !directory) {
    return { ok: false, invalidParams: false, message: `No packaged widget address for ${component.name}. Pass the URI registered by your server.` };
  }
  const uri = requestedUri ?? `${WIDGET_URI_PREFIX}${directory}`;
  let validatedUri: string;
  try {
    validatedUri = validateUiUri(uri);
  } catch (error) {
    return {
      ok: false,
      invalidParams: true,
      message: error instanceof ProtocolError ? error.message : String(error),
    };
  }
  const toolMeta = createUiToolMetadata(validatedUri, ['model', 'app']);
  return {
    ok: true,
    payload: {
      tag: component.tagName,
      resource: {
        uri: validatedUri,
        name: component.tagName,
        description: summarize(component.description),
        mimeType: MCP_APP_MIME_TYPE,
      },
      toolMeta,
    },
  };
}

export const EMBED_HANDLERS: Readonly<Record<string, (source: CatalogSource, args: JsonObject) => ToolOutcome>> = {
  widget_resource_metadata: widgetResourceMetadata,
};
