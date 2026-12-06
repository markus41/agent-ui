/** Stable MCP Apps extension revision (SEP-1865). */
export const MCP_APPS_PROTOCOL_VERSION = '2026-01-26' as const;
export const MCP_APPS_EXTENSION_ID = 'io.modelcontextprotocol/ui' as const;
export const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app' as const;

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export type JsonObject = { readonly [key: string]: JsonValue };
export type RequestId = string | number;
export type DisplayMode = 'inline' | 'fullscreen' | 'pip';
export type HostTheme = 'light' | 'dark';
export type HostPlatform = 'web' | 'desktop' | 'mobile';

export type AppInfo = {
  readonly name: string;
  readonly version: string;
};

export type AppCapabilities = {
  readonly experimental?: JsonObject;
  readonly tools?: { readonly listChanged?: boolean };
  readonly availableDisplayModes?: readonly DisplayMode[];
};

export type SandboxPermissions = {
  readonly camera?: Record<string, never>;
  readonly microphone?: Record<string, never>;
  readonly geolocation?: Record<string, never>;
  readonly clipboardWrite?: Record<string, never>;
};

export type SupportedContentBlockModalities = {
  readonly text?: Record<string, never>;
  readonly image?: Record<string, never>;
  readonly audio?: Record<string, never>;
  readonly resource?: Record<string, never>;
  readonly resourceLink?: Record<string, never>;
  readonly structuredContent?: Record<string, never>;
};

export type ResourceCsp = {
  readonly connectDomains?: readonly string[];
  readonly resourceDomains?: readonly string[];
  readonly frameDomains?: readonly string[];
  readonly baseUriDomains?: readonly string[];
};

export type HostCapabilities = {
  readonly experimental?: JsonObject;
  readonly openLinks?: Record<string, never>;
  readonly serverTools?: { readonly listChanged?: boolean };
  readonly serverResources?: { readonly listChanged?: boolean };
  readonly logging?: Record<string, never>;
  readonly message?: SupportedContentBlockModalities;
  readonly updateModelContext?: SupportedContentBlockModalities;
  readonly downloadFile?: Record<string, never>;
  readonly sampling?: { readonly tools?: Record<string, never> };
  readonly sandbox?: {
    readonly permissions?: SandboxPermissions;
    readonly csp?: ResourceCsp;
  };
};

export type ContainerDimensions = {
  readonly height?: number;
  readonly maxHeight?: number;
  readonly width?: number;
  readonly maxWidth?: number;
};

export type SafeAreaInsets = {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
};

export type HostContext = {
  readonly toolInfo?: {
    readonly id?: RequestId;
    readonly tool: JsonObject;
  };
  readonly theme?: HostTheme;
  readonly styles?: {
    readonly variables?: Readonly<Record<string, string>>;
    /** Host-owned font CSS. Consumers must not inject this without a CSP-aware policy. */
    readonly css?: { readonly fonts?: string };
  };
  readonly displayMode?: DisplayMode;
  readonly availableDisplayModes?: readonly DisplayMode[];
  readonly containerDimensions?: ContainerDimensions;
  readonly locale?: string;
  readonly timeZone?: string;
  readonly userAgent?: string;
  readonly platform?: HostPlatform;
  readonly deviceCapabilities?: {
    readonly touch?: boolean;
    readonly hover?: boolean;
  };
  readonly safeAreaInsets?: SafeAreaInsets;
};

export type InitializeResult = {
  readonly protocolVersion: typeof MCP_APPS_PROTOCOL_VERSION;
  readonly hostCapabilities: HostCapabilities;
  readonly hostInfo: AppInfo;
  readonly hostContext?: HostContext;
};

export type TextContent = { readonly type: 'text'; readonly text: string };
export type ContentBlock = JsonObject & { readonly type: string };

export type HostActionResult = JsonObject & { readonly isError?: boolean };
export type SamplingResult = JsonObject;

export type CallToolResult = {
  readonly content: readonly ContentBlock[];
  readonly structuredContent?: JsonValue;
  readonly _meta?: JsonObject;
  readonly isError?: boolean;
};

export type ReadResourceResult = {
  readonly contents: readonly JsonObject[];
};

export type AppToolDefinition = {
  readonly name: string;
  readonly description?: string;
  readonly inputSchema: JsonObject;
  readonly outputSchema?: JsonObject;
  readonly annotations?: JsonObject;
};

export type AppToolCallContext = {
  /** Aborts when the bridge disconnects, is destroyed, or begins host teardown. */
  readonly signal: AbortSignal;
};

export type AppTool = AppToolDefinition & {
  /** The context argument is additive; existing one-argument handlers remain valid. */
  readonly handler: (
    arguments_: JsonObject,
    context?: AppToolCallContext,
  ) => CallToolResult | Promise<CallToolResult>;
};

export type AppToolDiagnostic = {
  readonly toolName: string;
  readonly outcome: 'rejected' | 'cancelled' | 'failed';
  readonly reason:
    | 'capacity'
    | 'disconnect'
    | 'teardown'
    | 'invalid-input'
    | 'invalid-output'
    | 'handler-error'
    | 'timeout';
  readonly activeCalls: number;
  readonly queuedCalls: number;
};

export type AppEventMap = {
  initialized: InitializeResult;
  hostContextChanged: HostContext;
  toolInputPartial: { readonly arguments?: JsonObject };
  toolInput: { readonly arguments?: JsonObject };
  toolResult: CallToolResult;
  toolCancelled: { readonly reason?: string };
  toolsListChanged: Record<string, never>;
  resourcesListChanged: Record<string, never>;
  /** Content-free lifecycle detail; arguments and handler error text are never included. */
  appToolDiagnostic: AppToolDiagnostic;
  teardown: { readonly reason: string };
  protocolError: { readonly error: Error; readonly raw?: unknown };
};

export class McpAppsError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'McpAppsError';
  }
}

export class ProtocolError extends McpAppsError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ProtocolError';
  }
}

export class RequestTimeoutError extends McpAppsError {
  readonly method: string;
  readonly timeoutMs: number;

  constructor(method: string, timeoutMs: number) {
    super(`MCP Apps request \"${method}\" timed out after ${timeoutMs}ms.`);
    this.name = 'RequestTimeoutError';
    this.method = method;
    this.timeoutMs = timeoutMs;
  }
}

export class DisconnectedError extends McpAppsError {
  constructor(message = 'The MCP Apps bridge is disconnected.') {
    super(message);
    this.name = 'DisconnectedError';
  }
}

export class CapabilityUnavailableError extends McpAppsError {
  readonly capability: string;

  constructor(capability: string) {
    super(`The host did not negotiate the MCP Apps capability \"${capability}\".`);
    this.name = 'CapabilityUnavailableError';
    this.capability = capability;
  }
}

export class RpcError extends McpAppsError {
  readonly code: number;
  readonly data?: JsonValue;

  constructor(code: number, message: string, data?: JsonValue) {
    super(message);
    this.name = 'RpcError';
    this.code = code;
    if (data !== undefined) this.data = data;
  }
}
