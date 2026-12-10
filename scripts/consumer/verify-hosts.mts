import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function bundle(consumer, contents) {
  const result = await build({
    stdin: { contents, resolveDir: consumer, loader: 'ts' }, bundle: true, platform: 'browser', write: false,
    target: 'es2022', tsconfigRaw: { compilerOptions: {} },
  });
  return result.outputFiles[0].text;
}

async function widget(consumer) {
  const entry = join(consumer, 'widget-server.mjs');
  await writeFile(entry, "export { buildWidgetHtml } from '@ahling_dev/agent-ui-core/components/surface-shell/embedded/build-widget';\n" +
    "export { createUiResource } from '@ahling_dev/agent-ui-mcp-apps/server';\n");
  const { buildWidgetHtml, createUiResource } = await import(pathToFileURL(entry).href);
  const script = await bundle(consumer, `import { startWidget } from '@ahling_dev/agent-ui-core/components/surface-shell/embedded/widget-entry';
    globalThis.startWidget = startWidget;`);
  return createUiResource({ uri: 'ui://agent-ui-kit/consumer', name: 'Consumer', text: buildWidgetHtml(script) }).content;
}

async function serveWidget(content) {
  const server = createServer((req, res) => {
    if (req.url === '/resource') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(content));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><html lang="en"><body></body></html>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

export async function verifyHosts(consumer) {
  const src = await readFile(new URL('./hosts.mts', import.meta.url), 'utf8');
  const script = await bundle(consumer, src);
  const fixture = JSON.parse(await readFile(new URL('../../fixtures/ag-ui/tool-call-success.json', import.meta.url), 'utf8'));
  const content = await widget(consumer);
  const browser = await chromium.launch();
  const server = await serveWidget(content);
  try {
    const page = await browser.newPage();
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP widget server');
    await page.goto('http://127.0.0.1:' + address.port);
    await page.addScriptTag({ content: script });
    await page.evaluate(f => Promise.race([
      globalThis.proveHosts(f),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Host proof timed out')), 10_000)),
    ]), fixture);
    await page.evaluate(async () => {
      const response = await fetch("/resource");
      const resource = await response.json();
      globalThis.widgetLifetime = new AbortController();
      globalThis.widgetExit = globalThis.hostWidget(resource, globalThis.widgetLifetime.signal);
    });
    const frame = page.frameLocator('aui-app-host iframe');
    await frame.locator('aui-surface-shell').waitFor({ state: 'attached' });
    const sandbox = await page.locator('aui-app-host iframe').getAttribute('sandbox');
    if (sandbox !== 'allow-scripts') throw new Error('Unexpected iframe sandbox: ' + sandbox);
    await page.evaluate(async () => { globalThis.widgetLifetime.abort(); await globalThis.widgetExit; });
    if (await page.locator('aui-app-host').count()) throw new Error('Widget remained after scope close');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
