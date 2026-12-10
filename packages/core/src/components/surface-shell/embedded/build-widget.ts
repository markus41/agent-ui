import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  formatMessage,
  getLocaleContext,
  type LocaleContext,
} from '../../../localization.js';

// `buildWidgetHtml` runs server-side (wherever a consumer serves the ui://
// resource), so reading these at module load with plain fs is correct here
// -- unlike surface-shell.css?inline, which is compiled into a
// browser-delivered component and depends on the consumer's own bundler.
// `createRequire(...).resolve` is used (rather than a hardcoded relative
// path into packages/tokens/src) so this goes through
// @ahling_dev/agent-ui-tokens's declared package.json "exports" map, the same
// public surface a real consumer would resolve through, instead of reaching
// into the sibling package's internals. Read once at module scope -- "build
// time" in a repo with no separate build step -- rather than duplicating
// their contents as literal strings here, which would drift the moment
// either stylesheet changes.
const require = createRequire(import.meta.url);

/**
 * The token stylesheets are heavily commented for the people who maintain
 * them, and those comments are the only non-ASCII bytes in the emitted
 * document (em dashes, mostly). A ui:// document is handed to a host that may
 * serve it without a charset header, where a stray non-ASCII byte renders as
 * mojibake, so the document has to be ASCII by construction rather than by
 * hoping the host declares utf-8. Dropping the comments is what makes that
 * true, and it drops prose no browser reads out of every shipped widget.
 *
 * Safe as a plain regex here because neither stylesheet contains a string or
 * `url()` literal that could hold a `/*` sequence -- they are token
 * declarations and selectors only.
 */
function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n{3,}/g, '\n\n');
}

const rootCss = stripCssComments(
  readFileSync(require.resolve('@ahling_dev/agent-ui-tokens/root.css'), 'utf8'),
);
const mcpAppsCss = stripCssComments(
  readFileSync(require.resolve('@ahling_dev/agent-ui-tokens/adapters/mcp-apps.css'), 'utf8'),
);

/**
 * Emits the self-contained HTML document served at a ui:// resource.
 *
 * Everything is inlined because the spec's default CSP is
 *   default-src 'none'; script-src 'self' 'unsafe-inline';
 *   style-src 'self' 'unsafe-inline'; img-src 'self' data:;
 *   media-src 'self' data:; connect-src 'none';
 * There is no font-src, so it falls through to default-src 'none' and every
 * external font is blocked; connect-src 'none' blocks all fetch, including
 * localhost during development.
 *
 * The document adds a second, script-only CSP that authorizes the exact
 * generated module by hash. CSP policies intersect, so the host's
 * `unsafe-inline` compatibility allowance cannot authorize another inline
 * script injected into this document.
 *
 * Inlining `root.css` and `adapters/mcp-apps.css` is what makes every
 * `--aui-*` token in surface-shell.css resolve to something other than its
 * literal fallback. `data-host="mcp-apps"` on the element is what makes the
 * adapter's `[data-host='mcp-apps']` selector match at all — without it the
 * adapter stylesheet is present but inert. Three individually correct pieces
 * (the token cascade, the adapter, and widget-entry.ts's theme-sync) do
 * nothing together unless all three are wired here.
 */

export const WIDGET_MIME = 'text/html;profile=mcp-app';

/**
 * `</script` inside the bundle (e.g. a string literal a component renders)
 * would otherwise close our script element early — `unsafe-inline` is
 * granted, so whatever HTML follows would execute. Escaping the sequence
 * keeps it inert text inside the script body instead.
 */
function escapeScriptClose(js: string): string {
  return js.replace(/<\/script/gi, '<\\/script');
}

function escapeHtmlText(value: string): string {
  return value.replace(/[&<>]/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
  })[character]!);
}

const TAG_NAME = /^aui-[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type WidgetDocumentOptions = {
  /**
   * A catalog element to place inside the shell's default slot, so one built
   * document is one component's `ui://` resource rather than a bare shell the
   * host still has to populate. `<aui-surface-shell>` renders its slot only
   * in the `ready` state, so the element stays hidden until a tool result
   * arrives -- which is the same lifecycle a controlled consumer gets.
   *
   * Rejected unless it matches the catalog's own tag grammar: this string is
   * interpolated into markup inside a document that grants `unsafe-inline`,
   * so anything looser would be an injection site.
   */
  readonly componentTagName?: string;
};

function slottedElement(tagName: string | undefined): string {
  if (tagName === undefined) return '';
  if (!TAG_NAME.test(tagName)) {
    throw new Error(`"${tagName}" is not a valid aui custom-element tag.`);
  }
  // The shell hosting a second copy of itself renders nothing useful and
  // would double every state region, so the generic document is the answer
  // for the shell itself.
  if (tagName === 'aui-surface-shell') return '';
  return `<${tagName}></${tagName}>`;
}

/**
 * `context` stays the second positional parameter, and `options` is added
 * after it, so every existing call site keeps working unchanged.
 */
export function buildWidgetHtml(
  bundledJs: string,
  context: LocaleContext = getLocaleContext(),
  options: WidgetDocumentOptions = {},
): string {
  const scriptBody = `${escapeScriptClose(bundledJs)}\nstartWidget();`;
  const scriptHash = createHash('sha256').update(scriptBody).digest('base64');
  const slotted = slottedElement(options.componentTagName);

  return `<!doctype html>
<html lang="${context.locale}" dir="${context.direction}" data-aui-time-zone="${context.timeZone}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="script-src 'sha256-${scriptHash}'">
<title>${escapeHtmlText(formatMessage(context, 'embeddedWidget.title', 'Agent surface'))}</title>
<style>
  html, body { margin: 0; padding: 0; background: transparent; }
  body { color-scheme: light dark; }
${rootCss}
${mcpAppsCss}
</style>
</head>
<body>
<aui-surface-shell state="loading" brand-strength="inherit-host" data-host="mcp-apps">${slotted}</aui-surface-shell>
<script type="module">${scriptBody}</script>
</body>
</html>
`;
}
