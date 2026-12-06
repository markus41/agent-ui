type CallWidgetTool = (
  name: string,
  args: Readonly<Record<string, string>>,
) => Promise<{ readonly isError?: boolean }>;

type WidgetTools = { readonly callTool: CallWidgetTool; readonly canCallTools: () => boolean };

/** Makes negotiated tool access available without adding to HostBridge's public API. */
export const widgetTools = new WeakMap<object, WidgetTools>();

/** The existing widget connection, available to compositions built into the document. */
export const widgetConnections = new WeakMap<HTMLElement, WidgetTools & {
  readonly signal: AbortSignal;
}>();
