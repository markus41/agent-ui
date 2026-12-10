#!/usr/bin/env node
// Agent-authored recipe compositions and measured browser observations, not an
// independent model benchmark or a replacement for human task/visual review.
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const cli = resolve(process.argv[2] ?? join(repo, 'packages/core/dist/mcp-server/catalog-cli.js'));
const output = resolve(process.argv[3] ?? join(repo, '.scratch/task-outcomes'));
const packageRoot = resolve(dirname(cli), '../..');
const requirePackage = createRequire(join(packageRoot, 'package.json'));
const tasks = JSON.parse(await readFile(new URL('./tasks.json', import.meta.url), 'utf8'));
await mkdir(output, { recursive: true });
const hash = async (path) => createHash('sha256').update(await readFile(path)).digest('hex');
const manifest = {
  evaluationKind: 'agent-authored-recipe-composition',
  humanReview: 'not performed',
  cliSourceCommit: spawnSync('git', ['-C', packageRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout?.trim() || null,
  harnessSourceCommit: spawnSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout?.trim() || null,
  node: process.version,
  cliSha256: await hash(cli),
  catalogSha256: await hash(join(packageRoot, 'dist/catalog.json')),
  recipesSha256: await hash(join(packageRoot, 'dist/recipes.json')),
  packageManifestVersion: JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8')).version,
  artifactCatalogVersion: JSON.parse(await readFile(join(packageRoot, 'dist/catalog.json'), 'utf8')).packageVersion,
  tasks: [],
};
function call(name, args, trace) {
  const result = spawnSync(process.execPath, [cli, name, '-'], {
    input: JSON.stringify(args), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  const response = JSON.parse(result.stdout);
  trace.push({ request: { name, arguments: args }, exitCode: result.status, response, stderr: result.stderr });
  if (result.status !== 0 || !response.ok) throw new Error(`${name} failed; see task trace.`);
  return response.payload;
}
const escape = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const browser = await chromium.launch({ headless: true });
try {
  for (const task of tasks) {
    const directory = join(output, task.id);
    await mkdir(directory, { recursive: true });
    const trace = [];
    call('search_recipes', { intent: task.task, limit: 5 }, trace);
    call('get_recipe', { name: task.recipe }, trace);
    const composition = call('render_recipe', { name: task.recipe, mode: 'html' }, trace);
    const nodes = [...composition.html.matchAll(/<(aui-[\w-]+) id="([^"]+)"/g)];
    const contracts = [];
    for (const [, tag, id] of nodes) {
      contracts.push(call('get_component_schema', { tag }, trace));
      call('validate_props', { tag, props: composition.data[id] ?? {} }, trace);
    }
    await writeFile(join(directory, 'trace.json'), JSON.stringify(trace, null, 2));
    await writeFile(join(directory, 'composition.json'), JSON.stringify(composition, null, 2));
    const imports = composition.imports.map((specifier) => {
      const match = /^@ahling_dev\/agent-ui-core\/components\/([a-z0-9-]+)$/.exec(specifier);
      if (!match) throw new Error(`Unsupported component import: ${specifier}`);
      return `import ${JSON.stringify(join(packageRoot, 'dist/components', match[1], `${match[1]}.js`))};`;
    });
    const events = [...new Set(contracts.flatMap((contract) => contract.events.map((event) => event.browserName)))].filter(Boolean);
    await build({
      stdin: { contents: `${imports.join('\n')}\nwindow.observedEvents=[];\nfor(const name of ${JSON.stringify(events)}) document.addEventListener(name,event=>window.observedEvents.push({name,detail:event.detail}));\nfor(const [id,props] of Object.entries(${JSON.stringify(composition.data)})) Object.assign(document.getElementById(id),props);\nwindow.compositionReady=Promise.all([...document.querySelectorAll('*')].map(node=>node.updateComplete));`, resolveDir: packageRoot },
      outfile: join(directory, 'composition.js'), bundle: true, format: 'iife', platform: 'browser', target: 'es2022',
      tsconfigRaw: { compilerOptions: {} },
    });
    await copyFile(requirePackage.resolve('@ahling_dev/agent-ui-tokens/root.css'), join(directory, 'tokens.css'));
    await writeFile(join(directory, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(task.id)}</title><link rel="stylesheet" href="tokens.css"><style>body{margin:0;padding:24px;font-family:var(--aui-font-sans,system-ui);color:var(--aui-text,#f7f9fc);background:var(--aui-surface-base,#060b14)}main{max-width:960px;margin:auto;min-width:0}h1{font-size:20px}button{margin-block:16px}</style><body><main><h1>${escape(task.task)}</h1><button id="before">Before composition</button>${composition.html}<button id="after">After composition</button></main><script src="composition.js"></script></body></html>`);
    const observations = [];
    for (const width of [1280, 420]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(pathToFileURL(join(directory, 'index.html')).href);
      await page.evaluate(() => window.compositionReady);
      const measured = await page.evaluate(() => {
        function descendants(root) { return [...root.querySelectorAll('*')].flatMap((node) => [node, ...(node.shadowRoot ? descendants(node.shadowRoot) : [])]); }
        const elements = descendants(document);
        return {
          visibleText: elements.filter((node) => node.getClientRects().length).map((node) => [...node.childNodes].filter((child) => child.nodeType === Node.TEXT_NODE).map((child) => child.textContent).join(' ')).join(' ').replace(/\s+/g,' ').trim(),
          documentOverflow: document.documentElement.scrollWidth > innerWidth,
          unregisteredTags: [...new Set(elements.filter((node) => node.localName.startsWith('aui-') && !customElements.get(node.localName)).map((node) => node.localName))],
        };
      });
      await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
      const accessibility = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] } })).violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map((node) => node.target) })));
      await page.locator('#before').focus();
      const keyboardPath = [];
      for (let step = 0; step < 30; step++) {
        await page.keyboard.press('Tab');
        const active = await page.evaluate(() => { let node = document.activeElement; while(node?.shadowRoot?.activeElement) node=node.shadowRoot.activeElement; return { tag: node?.localName, id: node?.id, label: node?.getAttribute('aria-label') ?? node?.textContent?.trim().slice(0,100) }; });
        keyboardPath.push(active);
        if(active.id === 'after') break;
      }
      await page.screenshot({ path: join(directory, `${width}.png`), fullPage: true });
      const interactions = [];
      if (task.id === 'sources-answer') {
        await page.getByRole('button', { name: /UPGRADING.md/ }).focus();
        await page.keyboard.press('Enter');
        interactions.push({ action: 'activate source with Enter', events: await page.evaluate(() => window.observedEvents) });
      } else if (task.id === 'sources-followup') {
        const input = page.getByRole('textbox', { name: 'Ask a question' });
        await input.fill('Which roadmap risks are still open?');
        await page.getByRole('checkbox', { name: 'Summarize the roadmap' }).click();
        interactions.push({ action: 'select suggestion after typing draft', draftAfter: await input.inputValue(), events: await page.evaluate(() => window.observedEvents) });
      } else if (task.id === 'approval-review') {
        await page.getByRole('button', { name: "Don't run it", exact: true }).focus();
        await page.keyboard.press('Enter');
        interactions.push({ action: 'decline with Enter; no host adapter', events: await page.evaluate(() => window.observedEvents), componentState: await page.evaluate(() => ({ decision: document.querySelector<HTMLElement & { decision: string }>('#approval').decision, phase: document.querySelector<HTMLElement & { phase: string }>('#call').phase })) });
      } else if (task.id === 'artifact-export') {
        await page.getByRole('button', { name: 'Open', exact: true }).focus();
        await page.keyboard.press('Enter');
        interactions.push({ action: 'request open with Enter; no file resolver', events: await page.evaluate(() => window.observedEvents) });
      }
      observations.push({ width, ...measured, requiredText: task.requiredText.map((text) => ({ text, found: measured.visibleText.includes(text) })), accessibility, keyboardPath, keyboardExitReached: keyboardPath.at(-1)?.id === 'after', interactions, pageErrors: errors });
      await page.close();
    }
    await writeFile(join(directory, 'observations.json'), JSON.stringify(observations, null, 2));
    manifest.tasks.push({ ...task, artifact: relative(output, directory).replaceAll('\\','/'), observations, taskCompletion: 'requires agent review and real host proof', humanReview: 'not performed' });
    process.stdout.write(`${task.id}: observations captured\n`);
  }
} finally {
  await browser.close();
  await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2));
}
