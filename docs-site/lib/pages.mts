/**
 * Every page body. All of it derived; none of it typed out.
 *
 * The one rule this file exists to hold: a fact about a component appears
 * here only as a read from the merged catalog model. There is no list of
 * component names, no props table, no event name, no state name written
 * down. Add a component, a prop, an event or a part to the library and it
 * appears here on the next build; remove one and it disappears. That is the
 * whole reason to generate a docs site rather than write one.
 */

import { esc, code, join, jsonScript, note, slug, table } from './html.mts';
import { compactToc } from './layout.mts';
import { renderHtmlSnippet } from './html-snippet.mts';
import { componentPresentations } from '../../packages/core/src/mcp-server/presentations.ts';
import { importSpecifier } from '../../packages/core/src/mcp-server/catalog-document.ts';

/** Where a recorded commit is resolvable. The repository, not this site. */

/* ------------------------------------------------------------------ *
 * Accessibility status
 * ------------------------------------------------------------------ */

/**
 * The accessibility evidence for one entry, read out of
 * `tools/guards/a11y-report.json`.
 *
 * Every number here was produced by a guard run, never by this file: the
 * report is written by `pnpm snapshot:a11y` from the same sweep
 * `tools/guards/a11y.test.ts` gates on, and it is only written when that sweep
 * finds zero violations. So the page states what was proven, about which
 * commit, and which two rules were proven somewhere else — real browsers, in
 * the visual matrix — rather than asserting a component "is accessible".
 *
 * `paths` carries the relative links out of this page: component pages sit one
 * directory below the catalog root, the summary sits at it.
 */
function a11yStatus(report, name, paths) {
  const parts = [];
  if (!report) {
    return note(
      'gap',
      'No accessibility report was available at build time, so this component\'s status could not be shown. Generate it with <code>pnpm snapshot:a11y</code> and rebuild.',
    );
  }
  const row = report.entries?.[name] ?? null;
  if (!row) {
    return note(
      'gap',
      `<code>${esc(name)}</code> is not in <code>tools/guards/a11y-report.json</code>. The report is stale — regenerate it with <code>pnpm snapshot:a11y</code>.`,
    );
  }

  parts.push('<div class="prose">');
  parts.push(
    `<p>${esc(report.rules.length)} axe rules were evaluated against ${esc(row.surfaces)} rendered surfaces of <code>${esc(row.tagName)}</code> — ${esc(row.states.length)} designed states x ${esc(row.variants)} prop variant${row.variants === 1 ? '' : 's'} — with ${esc(row.violations)} violations. The report is only written when the sweep is clean, so its presence is the evidence.</p>`,
  );
  parts.push('</div>');

  parts.push('<ul class="meta-row">');
  parts.push(chip('rules proven', String(report.rules.length)));
  parts.push(chip('states', row.states.join(', ')));
  parts.push(chip('prop variants', String(row.variants)));
  parts.push(chip('surfaces checked', String(row.surfaces)));
  parts.push(chip('violations', String(row.violations)));
  parts.push('</ul>');

  parts.push(
    table({
      caption: `${name} accessibility status`,
      head: ['Proven', 'Rules', 'Where'],
      rows: [
        [
          'Under jsdom, on every state and prop variant',
          code(String(report.rules.length)),
          code('tools/guards/a11y.test.ts'),
        ],
        [
          'In real browsers, on the full theme and brand matrix',
          esc(report.browser.rules.join(', ')),
          code(report.browser.spec),
        ],
        [
          'Last verified at commit',
          code(report.commit), // private-history commit: the public snapshot cannot link it
          code(report.generator),
        ],
      ],
    }),
  );

  parts.push('<div class="prose">');
  parts.push(
    `<p><a href="${esc(paths.summary)}">Accessibility status for every component</a> &middot; <a href="${esc(paths.guide)}">How the sweep works, and what a component must satisfy</a>.</p>`,
  );
  parts.push('</div>');
  return join(parts);
}

/**
 * The site-wide summary: one row per catalog entry, from the same artifact.
 *
 * It exists because the per-component section answers "is this one covered"
 * and nobody can answer "is anything NOT covered" by opening eighty pages. The
 * row count is the report's, so an entry the report is missing is visible here
 * as an absence rather than hidden behind a page that never got built.
 */
export function accessibilityPage(model, hrefFor) {
  const toc = [];
  const parts = [];
  const report = model.a11y;

  parts.push('<div class="prose">');
  parts.push('<p class="eyebrow">Accessibility</p>');
  parts.push('<h1>Accessibility status</h1>');
  parts.push(
    '<p class="lede">What the accessibility guards proved, per component, and where each rule was proven. Generated from <code>tools/guards/a11y-report.json</code>, which is written only when the sweep finds no violation.</p>',
  );
  parts.push('</div>');

  if (!report) {
    parts.push(
      note(
        'gap',
        'No accessibility report was available at build time. Generate it with <code>pnpm snapshot:a11y</code> and rebuild.',
      ),
    );
    return { body: join(parts), toc };
  }

  parts.push('<ul class="meta-row">');
  parts.push(chip('components', String(Object.keys(report.entries).length)));
  parts.push(chip('rules under jsdom', String(report.rules.length)));
  parts.push(chip('rules in browsers', report.browser.rules.join(', ')));
  parts.push(chip('last verified', report.commit));
  parts.push('</ul>');

  parts.push(heading(2, 'Coverage per component', toc));
  parts.push(
    table({
      caption: 'Accessibility coverage',
      head: ['Component', 'Tag', 'States', 'Prop variants', 'Surfaces', 'Rules', 'Violations'],
      rows: model.components.map((component) => {
        const row = report.entries[component.name] ?? null;
        return [
          `<a href="${esc(hrefFor(component))}">${esc(component.name)}</a>`,
          `<span class="prop-kind">${esc(component.tagName)}</span>`,
          row ? esc(row.states.length) : '<em class="req req-yes">not reported</em>',
          row ? esc(row.variants) : '',
          row ? esc(row.surfaces) : '',
          row ? esc(row.rulesEvaluated) : '',
          row ? esc(row.violations) : '',
        ];
      }),
    }),
  );

  parts.push(heading(2, 'Rules proven in a real browser', toc));
  parts.push('<div class="prose">');
  parts.push(
    `<p>${esc(report.browser.rules.join(' and '))} need rendered pixels and a real box model, which a jsdom tree does not have. They are disabled by name in the sweep and run instead in <code>${esc(report.browser.spec)}</code> over every component x theme x brand x display mode x state cell of the visual matrix (<code>${esc(report.browser.command)}</code>). Lowering axe's severity threshold in place of naming a rule is forbidden: a threshold silently drops whole categories.</p>`,
  );
  parts.push(
    `<p>Every other rule — ${esc(report.rules.length)} of them — is evaluated on every designed state and every enum prop variant of every entry. <a href="../docs/components/accessibility.html">Accessibility</a> in the documentation explains the sweep and what a new component must satisfy.</p>`,
  );
  parts.push('</div>');

  parts.push(heading(2, 'Rules evaluated under jsdom', toc));
  parts.push('<div class="prose">');
  parts.push(`<p>${report.rules.map((id) => code(id)).join(', ')}</p>`);
  parts.push('</div>');

  parts.push(heading(2, 'Where this page comes from', toc));
  parts.push('<div class="prose">');
  parts.push(
    table({
      caption: 'Provenance',
      head: ['Fact', 'Source'],
      rows: [
        ['Rules, states, variants, surfaces, violations', code('tools/guards/a11y-report.json')],
        ['The sweep that produced them', code('tools/guards/a11y.test.ts')],
        ['The staleness guard over the artifact', code('tools/guards/a11y-report.test.ts')],
        ['Regeneration', code(report.generator)],
        [
          'Last verified commit',
          code(report.commit), // private-history commit: the public snapshot cannot link it
        ],
      ],
    }),
  );
  parts.push('</div>');

  return { body: join(parts), toc };
}

/* ------------------------------------------------------------------ *
 * Shared fragments
 * ------------------------------------------------------------------ */

function componentsByName<T extends { name: string }>(components: readonly T[]) {
  return new Map(components.map(component => [component.name, component]));
}

function heading(level, text, toc, explicitId?: string) {
  const id = explicitId ?? slug(text);
  toc?.push({ id, text, level });
  return `<h${level} id="${id}">${esc(text)}</h${level}>`;
}

function chip(label, value) {
  return `<li class="chip"><strong>${esc(label)}</strong> <span>${esc(value)}</span></li>`;
}

export function htmlSnippet(component) {
  return renderHtmlSnippet({ ...component, componentImport: importSpecifier(component) }, component.previewProps ?? {});
}

/**
 * The declarative (A2UI) usage snippet.
 *
 * The site advertises three delivery modes -- controlled, declarative,
 * embedded -- and the Markdown twin carries a "Declarative (A2UI)" section for
 * every entry, but the HTML page a human actually browses only ever offered
 * HTML and the Effect host example. A reader following the declarative rung
 * of the adoption ladder through the website got no per-component example at
 * all (audit B-P1).
 *
 * Two messages, not one, and `v0.9` rather than `v1.0`. Both choices are the
 * protocol's, not a preference: `parseA2UIMessage`
 * (packages/a2ui/src/protocol.ts:317-322) accepts only
 * `DEFAULT_A2UI_PROTOCOL_VERSION` and `v0.9.1` unless a host opts in to more,
 * so a `v1.0` sample -- which may carry its components inline on
 * `createSurface` -- is rejected by a default host with "unsupported protocol
 * version". Under v0.9 the surface is created first and its components arrive
 * on `updateComponents`. Emitting the single-message v1.0 form would have been
 * a snippet that reads better and does not work.
 *
 * Within a component node, props are FLATTENED onto the node rather than
 * nested under a "props" key: `normalizeNode` routes every key that is not one
 * of the reserved ones (`id`, `component`, `catalogId`, `accessibility`,
 * `child`, `children`, `action`) into props. Values are the entry's own
 * preview payload, the same source the HTML snippet above uses.
 */
export function a2uiSnippet(component, catalogId) {
  const props = component.previewProps ?? {};
  const node = {
    id: component.tagName,
    component: component.name,
  };
  for (const property of component.properties) {
    if (!(property.name in props)) continue;
    const value = props[property.name];
    if (value === undefined || value === null) continue;
    node[property.name] = value;
  }

  const surfaceId = 'demo';
  const messages = [
    { version: 'v0.9', createSurface: { surfaceId, catalogId } },
    { version: 'v0.9', updateComponents: { surfaceId, components: [node] } },
  ];
  return messages.map((message) => JSON.stringify(message, null, 2)).join('\n\n');
}

export function controlledSnippet(component) {
  return `yield* mountControlled(${JSON.stringify(component.tagName)}, { parent, props: ${JSON.stringify(component.previewProps ?? {}, null, 2)} });`;
}

let exampleCounter = 0;

/**
 * One live example: a toolbar, a mounting stage, a code panel, and -- when
 * the component declares events -- a log the emitted events land in.
 *
 * The stage is empty in the generated HTML on purpose. It is filled by
 * `client/runtime.ts` with the real registered component, mounted through the
 * catalog entry's own `render()`. Baking a snapshot of the markup into the
 * page instead would produce documentation that keeps rendering correctly
 * after the component stops.
 */
interface ExampleOptions {
  state?: string;
  title?: string;
  palettes?: readonly string[];
  showCode?: boolean;
  showEvents?: boolean;
  mountLabel?: string;
  catalogId?: string;
  compact?: boolean;
  previewFirst?: boolean;
  launcher?: string;
  variants?: boolean;
}

function snippetPanel(id: string, title: string, copyLabel: string, snippet: string) {
  return join([
    `<div class="code-head"><span>${esc(title)}</span>`,
    `<button type="button" data-copy-target="${id}">${esc(copyLabel)}</button>`,
    '<span role="status" data-copy-status></span></div>',
    `<pre tabindex="0"><code id="${id}">${esc(snippet)}</code></pre>`,
  ]);
}

function presentationLabel(value: string) {
  const words = value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function presentationPicker(id: string, choices: ReturnType<typeof componentPresentations>) {
  if (!choices.length) return '';
  return join([
    `<label class="example-variant" for="${id}-variant"><span id="${id}-variant-label">Variant</span>`,
    `<select id="${id}-variant" data-example-variant aria-labelledby="${id}-variant-label" aria-describedby="${id}-variant-description" disabled>`,
    '<option value="preview">Default example</option>',
    ...choices.map((option) => {
      const label = 'label' in option
        ? option.label
        : `${presentationLabel(option.property)} · ${presentationLabel(String(option.value))}`;
      return `<option value="${esc(option.name)}">${esc(label)}</option>`;
    }),
    '<option value="custom" disabled hidden>Custom props</option>',
    '</select></label>',
  ]);
}

function samplePayloadControl(component, hasPicker: boolean) {
  if (!hasPicker || component.name !== 'ToolCallCard') return '';
  return '<label><input type="checkbox" data-example-payloads disabled> Show sample payloads</label>';
}

function examplePaletteControl(id: string, palettes: readonly string[]) {
  if (palettes.length === 0) return '';
  return join([
    `<label for="${id}-palette">Palette`,
    `<select id="${id}-palette" data-palette-switch>`,
    '<option value="">neutral</option>',
    ...palettes.map((palette) => `<option value="${esc(palette)}">${esc(palette)}</option>`),
    '</select></label>',
  ]);
}

const EXAMPLE_VIEW_TOGGLE = join([
  '<div class="segmented" role="group" aria-label="Example view">',
  '<button type="button" data-example-view="preview" aria-pressed="true">Preview</button>',
  '<button type="button" data-example-view="code" aria-pressed="false">Code</button>',
  '</div>',
]);

function exampleControlsBar({ id, component, title, palettes, picker, showCode }) {
  const paletteControl = examplePaletteControl(id, palettes);
  const viewToggle = showCode ? EXAMPLE_VIEW_TOGGLE : '';
  if (!title && !viewToggle && !paletteControl && !picker) return '';
  return join([
    '<div class="example-bar">',
    title ? `<span class="example-title">${esc(title)}</span>` : '',
    picker,
    samplePayloadControl(component, Boolean(picker)),
    paletteControl,
    viewToggle,
    '</div>',
  ]);
}

export function example(
  component,
  { state = 'ready', title, palettes = [], showCode = true, showEvents = showCode, mountLabel, catalogId, compact = false, previewFirst = false, launcher, variants = false }: ExampleOptions = {},
) {
  exampleCounter += 1;
  const id = `ex-${exampleCounter}`;
  const eventNames = (component.events ?? []).map((event) => event.browserName);
  const choices = variants ? componentPresentations(component) : [];
  const picker = presentationPicker(id, choices);

  const codePanel = showCode
    ? join([
        '<div class="example-code">',
        snippetPanel(`${id}-html`, 'HTML · current props', 'Copy HTML', htmlSnippet(component)),
        snippetPanel(`${id}-a2ui`, 'A2UI · default props', 'Copy A2UI', a2uiSnippet(component, catalogId)),
        snippetPanel(`${id}-effect`, 'Effect host · default props', 'Copy Effect', controlledSnippet(component)),
        '</div>',
      ])
    : '';

  // Only the primary example logs events. The state gallery and the theme
  // strip mount the same component a further nine times, and nine identical
  // "interact to see events" panels is noise standing where the reader is
  // trying to compare renders.
  const eventLog =
    eventNames.length === 0 || !showEvents
      ? ''
      : join([
          '<ul class="event-log" data-event-log aria-live="polite" aria-label="Emitted events">',
          '<li data-event-empty><span>Interact with the example above to see its events.</span></li>',
          '</ul>',
        ]);

  const bar = exampleControlsBar({ id, component, title, palettes, picker, showCode });
  const feedback = join([
    picker ? `<p class="example-variant-description" id="${id}-variant-description" data-variant-description role="status"></p>` : '',
    showCode ? '<p class="example-notice" data-example-notice role="status"></p>' : '',
  ]);

  return join([
    // `data-mount-label` says what THIS mount is demonstrating. A component
    // page mounts one entry up to ten times -- the primary example, six state
    // cards, three theme swatches -- and a component whose shadow root carries
    // a named landmark then produced that many identically-named landmarks on
    // one page, which a screen-reader user navigating by landmark cannot tell
    // apart (axe `landmark-unique`, WCAG 1.3.1). The runtime appends this to
    // each repeat's accessible name; the primary example is left unlabelled so
    // it keeps the component's own name.
    `<div class="example" data-example data-entry="${esc(component.name)}" data-state="${esc(state)}" data-view="preview"${previewFirst ? ' data-preview-first' : ''}${mountLabel ? ` data-mount-label="${esc(mountLabel)}"` : ''}${eventNames.length > 0 ? ` data-event-names="${esc(eventNames.join(','))}"` : ''}>`,
    compact || previewFirst ? '' : bar,
    previewFirst ? '' : feedback,
    launcher ? `<button class="showcase-launcher" type="button" data-showcase-launcher aria-controls="${id}-stage" aria-expanded="false">${esc(launcher)}</button>` : '',
    `<div class="example-stage" id="${id}-stage" data-example-stage>`,
    `<noscript>This example renders the real ${esc(component.tagName)} element and needs JavaScript. Every fact on this page -- props, events, parts, state copy -- is in the static markup above and below it.</noscript>`,
    '</div>',
    compact || previewFirst ? bar : '',
    previewFirst ? feedback : '',
    `<script type="application/json" data-example-props>${jsonScript(component.previewProps ?? {})}</script>`,
    picker ? `<script type="application/json" data-variant-options>${jsonScript(choices)}</script>` : '',
    showCode ? controlsPanel(id, component, { compact, collapsed: Boolean(picker) }) : '',
    codePanel,
    eventLog,
    '</div>',
  ]);
}

/**
 * The play-with-it panel: the form itself is built in the browser from the
 * schema-derived controls embedded here, so the same code path serves every
 * component page and the playground. Changing a value re-mounts the real
 * element through the catalog renderer and regenerates the HTML snippet.
 */
function controlsPanel(id: string, component, { compact, collapsed }: { compact: boolean; collapsed: boolean }) {
  const controls = component.controls ?? [];
  if (controls.length === 0) return '';
  const spec = {
    tagName: component.tagName,
    componentImport: importSpecifier(component),
    acceptsChildren: Boolean(component.acceptsChildren),
    attributes: component.attributes ?? {},
    controls: controls.map((control) => ({
      ...control,
      description:
        (component.properties ?? []).find((property) => property.name === control.name)?.description ?? '',
    })),
  };
  return join([
    `<details class="example-controls" data-example-controls-panel${compact || collapsed ? '' : ' data-collapse-mobile open'}>`,
    compact ? '<summary>Props</summary>' : `<summary>Play with the props <span class="nav-tag">${controls.length} controls</span></summary>`,
    `<form id="${id}-props" class="controls-form" data-controls-form aria-label="${esc(component.name)} props"></form>`,
    '<div class="controls-actions">',
    `<button type="button" data-controls-reset>Reset</button>`,
    compact ? '' : `<button type="button" data-controls-share>Copy link to this state</button>`,
    `<span class="controls-status" data-controls-status aria-live="polite"></span>`,
    '</div>',
    `<script type="application/json" data-example-controls>${jsonScript(spec)}</script>`,
    '</details>',
  ]);
}

/* ------------------------------------------------------------------ *
 * Playground
 * ------------------------------------------------------------------ */

/**
 * One page, every component: pick an entry, play with its schema-derived
 * controls, switch state, theme and palette, watch the events, copy the
 * HTML. Everything mounts through the catalog entry's own render(), from the
 * same built bundle the component pages use -- there is no second copy of
 * any component here.
 */
export function playgroundPage(model, palettes) {
  const toc = [];
  const parts = [];
  const first = model.components[0];
  const entries = model.components.map((component) => ({
    name: component.name,
    tagName: component.tagName,
    componentImport: importSpecifier(component),
    description: component.description ?? '',
    href: `components/${component.tagName}.html`,
    previewProps: component.previewProps ?? {},
    variants: playgroundVariants(component),
    acceptsChildren: Boolean(component.acceptsChildren),
    attributes: component.attributes ?? {},
    events: (component.events ?? []).map((event) => event.browserName),
    controls: (component.controls ?? []).map((control) => ({
      ...control,
      description:
        (component.properties ?? []).find((property) => property.name === control.name)?.description ?? '',
    })),
  }));

  parts.push('<div class="prose">');
  parts.push('<p class="eyebrow">Playground</p>');
  parts.push('<h1>Play with the catalog</h1>');
  parts.push(
    `<p class="lede">Try all ${model.components.length} components with named variants and editable props. Change the stage, try a designed state, or copy the HTML for the preview.</p>`,
  );
  parts.push('</div>');
  parts.push('<div class="playground-bar">');
  parts.push('<label for="playground-entry">Component</label>');
  parts.push('<select id="playground-entry" data-playground-entry>');
  for (const entry of entries) {
    parts.push(`<option value="${esc(entry.name)}">${esc(entry.name)} (${esc(entry.tagName)})</option>`);
  }
  parts.push('</select>');
  parts.push(`<a class="nav-tag" data-playground-doc-link href="${esc(first ? `components/${first.tagName}.html` : 'index.html')}">Component page</a>`);
  parts.push('</div>');
  parts.push(`<div data-playground-host data-palettes="${esc(palettes.join(','))}">`);
  if (first) parts.push(example(first, { state: 'ready', title: `${first.tagName}`, palettes, variants: true }));
  parts.push('</div>');
  parts.push('<details class="about-component" data-collapse-mobile open>');
  parts.push('<summary>About this component</summary>');
  parts.push(`<p class="prose" data-playground-description>${esc(first?.description ?? '')}</p>`);
  parts.push('</details>');
  parts.push(`<script type="application/json" data-playground-model>${jsonScript(entries)}</script>`);
  parts.push(heading(2, 'How this works', toc));
  parts.push(
    '<div class="prose"><p>The controls are generated from each entry\'s Zod schema at build time: an enum becomes a select over its members, a boolean a checkbox, a number or string an input, structured data a JSON editor. Values are applied as properties on the real element, <code>state</code> last, exactly as the visual gate mounts components. Nothing here is a copy: the bundle behind this page imports every component from <code>packages/core/dist</code>.</p></div>',
  );
  return { body: join(parts), toc };
}

function playgroundVariants(component) {
  const id = 'playground-variant';
  const choices = componentPresentations(component);
  return {
    picker: presentationPicker(id, choices),
    description: `<p class="example-variant-description" id="${id}-variant-description" data-variant-description role="status"></p>`,
    options: choices,
  };
}

/* ------------------------------------------------------------------ *
 * Component page
 * ------------------------------------------------------------------ */

function firstSentence(text) {
  const clean = String(text ?? '').trim();
  const match = clean.match(/^.*?[.!?](?=\s|$)/);
  return match ? match[0] : clean.slice(0, 160);
}

/** Catalog › Category › Component, with previous and next inside the category. */
function componentWayfinding(component, model, position) {
  const category = (model.categories ?? []).find((c) => c.id === component.category);
  const crumbs = [
    `<a href="${position === 'top' ? '../index.html' : '../index.html'}">Catalog</a>`,
    category ? `<a href="../index.html#${esc(category.id)}">${esc(category.label)}</a>` : '',
    `<span aria-current="page">${esc(component.name)}</span>`,
  ].filter(Boolean);
  if (position === 'top') return `<nav class="breadcrumbs" aria-label="Breadcrumb">${crumbs.join('<span class="crumb-sep" aria-hidden="true">›</span>')}</nav>`;
  if (!category) return '';
  const list = category.components;
  const index = list.findIndex((c) => c.name === component.name);
  const prev = list[index - 1];
  const next = list[index + 1];
  const link = (c, rel, label) => c ? `<a class="pager-link pager-${rel}" href="${esc(c.tagName)}.html" rel="${rel}"><span class="pager-label">${label}</span><strong>${esc(c.name)}</strong><span class="nav-tag">${esc(c.tagName)}</span></a>` : `<span class="pager-link pager-${rel} pager-empty"></span>`;
  return `<nav class="pager" aria-label="${esc(category.label)}: previous and next">${link(prev, 'prev', 'Previous')}<a class="pager-up" href="../index.html#${esc(category.id)}">All ${esc(category.label.toLowerCase())} (${list.length})</a>${link(next, 'next', 'Next')}</nav>`;
}

function appendSelection(parts, toc, component, model: { components: readonly { name: string; tagName: string }[] }) {
  /* --- Choosing this component --- */
  const alternatives = component.alternatives ?? [];
  if (component.whenToUse || component.doNotUse || alternatives.length > 0) {
    parts.push(heading(2, 'Choosing this component', toc));
    parts.push('<div class="prose">');
    if (component.deprecated) {
      parts.push(
        note(
          'gap',
          `Deprecated in ${esc(component.deprecated.since)}. Use <code>${esc(component.deprecated.replacedBy)}</code>; removable no earlier than ${esc(component.deprecated.removeAfter)}.`,
        ),
      );
    }
    if (component.whenToUse) parts.push(`<p><strong>Use it to</strong> ${esc(component.whenToUse)}</p>`);
    if (component.doNotUse) parts.push(`<p><strong>Do not</strong> ${esc(component.doNotUse)}</p>`);
    if (alternatives.length > 0) {
      const byName = componentsByName(model.components ?? []);
      parts.push(
        `<p><strong>Instead consider</strong> ${join(
          alternatives.map((name) => {
            const target = byName.get(name);
            return target
              ? `<a href="${esc(target.tagName)}.html">${esc(name)}</a>`
              : `<code>${esc(name)}</code>`;
          }),
          ', ',
        )}.</p>`,
      );
    }
    parts.push('</div>');
  }
}

function appendExample(parts, toc, component, model, palettes) {
  /* --- Example --- */
  parts.push(heading(2, 'Example', toc));
  if (component.name === 'Tooltip') {
    parts.push('<p class="stage-note">Focus or hover over Private workspace to read its description. Press Escape to dismiss it.</p>');
  }
  parts.push(
    example(component, {
      state: 'ready',
      variants: true,
      previewFirst: true,
      palettes,
      catalogId: model.catalogId,
    }),
  );
  if (!component.hasCuratedPreview) {
    parts.push(
      note(
        'gap',
        'This entry ships no curated <code>preview</code>, so the example above is mounted with schema-derived placeholder data (<code>"sample"</code>, <code>1</code>). The rendering is real; the content is not representative.',
      ),
    );
  }

}

function appendAnatomy(parts, toc, component) {
  /* --- Anatomy --- */
  parts.push(heading(2, 'Anatomy', toc));
  if (component.parts && component.parts.length > 0) {
    parts.push(
      `<div class="prose"><p>${esc(component.name)} exposes ${component.parts.length} named region${component.parts.length === 1 ? '' : 's'} as CSS Shadow Parts. <code>::part()</code> is the only styling hook that crosses a shadow boundary, so this list is the entire public styling surface -- and it is a contract: renaming one of these breaks a consumer exactly as renaming a prop does.</p></div>`,
    );
    parts.push('<ul class="parts-list">');
    for (const part of component.parts) {
      parts.push(`<li>${esc(component.tagName)}::part(${esc(part)})</li>`);
    }
    parts.push('</ul>');
    parts.push(
      `<pre tabindex="0"><code>${esc(`${component.tagName}::part(${component.parts[0]}) {\n  border-radius: var(--aui-radius-lg);\n}`)}</code></pre>`,
    );
    parts.push(
      `<div class="prose">${note('info', `Source: <code>${esc(component.partsSource ?? 'unknown')}</code>.`)}</div>`,
    );
  } else if (component.parts) {
    parts.push(
      note(
        'gap',
        `<code>${esc(component.name)}</code> declares no parts. It can be consumed but not adapted, and a consumer who cannot adapt a component rebuilds it instead.`,
      ),
    );
  } else {
    parts.push(
      note(
        'gap',
        'No <code>parts</code> were available from either the published catalog or the registered one, so this component\'s styling surface cannot be shown. Rebuild the packages (<code>node ./scripts/build-packages.mts</code>) and regenerate.',
      ),
    );
  }
}

function appendProperties(parts, toc, component) {
  /* --- Props --- */
  parts.push(heading(2, 'Props', toc));
  parts.push(
    '<div class="prose"><p>Generated from the published catalog. <code>props</code> is data the agent sets; <code>personalization</code> is a preference the person owns, which is why the two are separated at the schema and not merged into one bag.</p></div>',
  );
  parts.push(
    table({
      caption: `${component.name} props`,
      head: ['Prop', 'Type', 'Required', 'Description'],
      rows: component.properties.map((property) => {
        const meta = component.attributes?.[property.name] ?? null;
        const attributeLine = meta
          ? meta.attribute
            ? `<span class="nav-tag">attribute <code>${esc(meta.attribute)}</code></span>`
            : '<span class="nav-tag">property only</span>'
          : '';
        return [
          `<span class="prop-name">${esc(property.name)}</span>${attributeLine}<span class="nav-tag">${esc(property.source)}</span>`,
          `<span class="prop-kind">${esc(property.kind)}</span>`,
          property.required
            ? '<span class="req req-yes">required</span>'
            : '<span class="req req-no">optional</span>',
          property.description
            ? esc(property.description)
            : '<em class="req req-yes">undocumented</em>',
        ];
      }),
    }),
  );
}

function appendEvents(parts, toc, component) {
  /* --- Events --- */
  parts.push(heading(2, 'Events', toc));
  const events = component.events ?? [];
  if (events.length === 0) {
    parts.push(
      '<div class="prose"><p>This component emits no events. It renders what it is given and reports nothing back.</p></div>',
    );
  } else {
    parts.push(
      '<div class="prose"><p><code>browserName</code> is the real composed DOM event emitted by the custom element. The example above logs these events live; protocol adapters consume the same neutral event contract.</p></div>',
    );
    parts.push(
      table({
        caption: `${component.name} events`,
        head: ['Event', 'Browser event', 'Description'],
        rows: events.map((event) => [
          `<span class="prop-name">${esc(event.name)}</span>`,
          `<span class="prop-kind">${esc(event.browserName)}</span>`,
          esc(event.description ?? ''),
        ]),
      }),
    );
    for (const event of events) {
      parts.push(`<h3 id="${slug(`${component.name} ${event.name} detail`)}">${esc(event.name)} detail</h3>`);
      parts.push(
        table({
          caption: `${event.name} detail`,
          head: ['Field', 'Type', 'Required', 'Description'],
          rows: (event.detail ?? []).map((field) => [
            `<span class="prop-name">${esc(field.name)}</span>`,
            `<span class="prop-kind">${esc(field.kind)}</span>`,
            field.required
              ? '<span class="req req-yes">required</span>'
              : '<span class="req req-no">optional</span>',
            field.description ? esc(field.description) : '<em class="req req-yes">undocumented</em>',
          ]),
        }),
      );
    }
  }
}

function appendStateCard(parts, state, component, model) {
  const copy = component.states[state];
  parts.push('<figure class="stage-card">');
  parts.push(
    `<figcaption><b>${esc(state)}</b>${model.requiredStates.includes(state) ? '<span>required</span>' : '<span>implicit</span>'}</figcaption>`,
  );
  parts.push(example(component, { state, showCode: false, mountLabel: `${state} state preview` }));
  // The mounted element renders this same copy itself -- `renderStateBlock`
  // in `packages/core/src/surface-element.ts` draws the title, detail and
  // action for every non-ready state. Printing it again beside the element
  // duplicated the whole gallery: 80 components x 6 states, roughly 450
  // doubled text blocks sitewide, on the one section the prose above calls
  // make-or-break.
  //
  // It is not merely redundant. The element runs its copy through
  // `formatMessage`, so under a locale the live text is translated and this
  // static copy is not -- the two would disagree, and the static one would
  // be wrong. The element owns the copy; exactly one of them may render it.
  //
  // Kept inside <noscript> because the example stage is empty without
  // scripting, and the stage's own noscript line promises that every fact
  // on the page -- state copy included -- is in the static markup. This is
  // where that promise is paid for the States section.
  if (copy) {
    parts.push('<noscript><div class="state-copy">');
    parts.push(`<b>${esc(copy.title)}</b>`);
    if (copy.detail) parts.push(esc(copy.detail));
    if (copy.action) parts.push(`<div>Action: ${esc(copy.action)}</div>`);
    parts.push('</div></noscript>');
  }
  parts.push('</figure>');
}

function appendStates(parts, toc, component, model) {
  /* --- States --- */
  parts.push(heading(2, 'States', toc));
  if (component.states && model.requiredStates) {
    parts.push(
      `<div class="prose"><p>The ${model.requiredStates.length} designed states are mandatory, plus the implicit <code>ready</code>. The interval between asking and answering is most of an agent interaction and it is where agent UIs are consistently worst, so a component that ships without them is not finished. Each card below is the real element rendering its own copy -- it never apologises, an error names what failed, and an empty state offers an action.</p></div>`,
    );
    parts.push('<div class="stage-grid">');
    for (const state of model.surfaceStates) {
      appendStateCard(parts, state, component, model);
    }
    parts.push('</div>');
  } else {
    parts.push(
      note(
        'gap',
        'State copy was not available from the protocol-neutral catalog or the registered runtime, so the state gallery could not be generated.',
      ),
    );
  }
}

function appendComponentMetadata(parts, component) {
  parts.push('<ul class="meta-row">');
  parts.push(chip('tag', component.tagName));
  if (component.deprecated) {
    parts.push(
      chip(
        'deprecated',
        `since ${component.deprecated.since}, use ${component.deprecated.replacedBy}`,
      ),
    );
  }
  parts.push(chip('props', String(component.properties.length)));
  parts.push(chip('events', String((component.events ?? []).length)));
  parts.push(chip('children', component.acceptsChildren ? 'projected' : 'none'));
  if (component.personalization) {
    parts.push(
      chip(
        'personalization',
        component.personalization.length > 0 ? component.personalization.join(', ') : 'opted out',
      ),
    );
  }
  parts.push('</ul>');
}

export function componentPage(component, model, palettes) {
  const toc = [];
  const parts = [];

  const summary = firstSentence(component.description);
  const remainder = component.description?.trim().slice(summary.length).trim();
  parts.push(componentWayfinding(component, model, 'top'));
  parts.push('<header class="prose component-intro">');
  parts.push(`<h1>${esc(component.name).replace(/([a-z0-9])([A-Z])/g, '$1<wbr>$2')}</h1>`);
  parts.push(summary
    ? `<p class="lede">${esc(summary)}</p>`
    : note('gap', 'The catalog has no description for this component.'));
  if (component.status && component.status !== 'stable') {
    parts.push(`<ul class="meta-row">${chip('status', component.status)}</ul>`);
  }
  parts.push('</header>');

  appendExample(parts, toc, component, model, palettes);

  const detailsPosition = parts.length;
  parts.push('<details class="component-details prose"><summary>Component details</summary>');
  if (remainder) parts.push(`<p>${esc(remainder)}</p>`);
  appendComponentMetadata(parts, component);
  parts.push('</details>');

  appendSelection(parts, toc, component, model);

  appendAnatomy(parts, toc, component);

  appendProperties(parts, toc, component);

  appendEvents(parts, toc, component);

  appendStates(parts, toc, component, model);

  /* --- Accessibility status --- */
  parts.push(heading(2, 'Accessibility status', toc));
  parts.push(
    a11yStatus(model.a11y, component.name, {
      summary: '../accessibility.html',
      guide: '../../docs/components/accessibility.html',
    }),
  );

  /* --- Themes --- */
  parts.push(heading(2, 'Themes', toc));
  parts.push(
    '<div class="prose"><p>Three themes, one attribute. <code>[data-theme]</code> on any ancestor redeclares the whole token set for that subtree, which is why a surface can carry a theme its host does not. These three are the same component, mounted three times, differing only by the attribute on the wrapper.</p></div>',
  );
  parts.push('<div class="theme-strip theme-strip-components">');
  for (const theme of ['light', 'dark', 'truedark']) {
    parts.push(`<section class="theme-card" data-theme="${esc(theme)}">`);
    parts.push(`<h3>data-theme="${esc(theme)}"</h3>`);
    parts.push('<div class="theme-body">');
    parts.push(example(component, { state: 'ready', showCode: false, mountLabel: `${theme} theme preview` }));
    parts.push('</div>');
    parts.push('</section>');
  }
  parts.push('</div>');

  /* --- Provenance --- */
  parts.push(heading(2, 'Where this page comes from', toc));
  parts.push('<div class="prose">');
  parts.push(
    table({
      caption: 'Provenance',
      head: ['Fact', 'Source'],
      rows: [
        ['Tag name, props, events, children', code('catalog.json')],
        ['Description', code(component.descriptionSource ?? 'not published')],
        ['Parts', code(component.partsSource ?? 'not published')],
        ['State copy', code(component.statesSource ?? 'not published')],
        ['Accessibility status', code('tools/guards/a11y-report.json')],
        ['Preview payload', code('registered catalog')],
        ['HTML attribute names', code('Lit elementProperties')],
        [
          'Effect host bindings',
          code('@ahling_dev/agent-ui-core/controlled'),
        ],
      ],
    }),
  );
  parts.push('</div>');

  parts.push(componentWayfinding(component, model, 'bottom'));
  const jumpLinks = compactToc(toc);
  if (jumpLinks) parts.splice(detailsPosition, 0, jumpLinks);

  return { body: join(parts), toc };
}

/* ------------------------------------------------------------------ *
 * Tokens page
 * ------------------------------------------------------------------ */

/**
 * A specimen that is ALSO the measuring instrument.
 *
 * Every specimen declares `data-token-probe` naming the one CSS property it
 * applied the token to. That is what makes the "Resolved" column truthful:
 * `getComputedStyle(el).getPropertyValue('--aui-space-4')` returns the
 * substituted declaration, `calc(16px * var(--aui-density, 1))`, because a
 * custom property is only resolved where it is USED, not where it is
 * declared. Reading the probe's `width` instead returns `16px`. Same story
 * for every `color-mix()` in the palette: the swatch's `background-color`
 * is the real colour, the custom property is the recipe.
 */
function probe(name, property, markup) {
  return markup.replace(
    '<span ',
    `<span data-token-probe="${esc(property)}" data-token-name="${esc(name)}" `,
  );
}

function specimen(token) {
  const { name, kind } = token;
  const v = `var(${esc(name)})`;
  switch (kind) {
    case 'color':
      return `<span class="swatch">${probe(name, 'background-color', `<span style="background: ${v}"></span>`)}</span>`;
    case 'space':
      return probe(name, 'width', `<span class="spec-bar" style="inline-size: ${v}"></span>`);
    case 'radius':
      return probe(
        name,
        'border-top-left-radius',
        `<span class="spec-radius" style="border-radius: ${v}"></span>`,
      );
    case 'fontsize':
      return probe(name, 'font-size', `<span class="spec-type" style="font-size: ${v}">Ag</span>`);
    case 'weight':
      return probe(
        name,
        'font-weight',
        `<span class="spec-type" style="font-weight: ${v}">Ag</span>`,
      );
    case 'fontfamily':
      return probe(
        name,
        'font-family',
        `<span class="spec-type" style="font-family: ${v}">Ag 123</span>`,
      );
    case 'duration':
      return probe(
        name,
        'animation-duration',
        `<span class="spec-motion" style="animation-duration: ${v}"></span>`,
      );
    case 'easing':
      return probe(
        name,
        'animation-timing-function',
        `<span class="spec-motion" style="animation-timing-function: ${v}"></span>`,
      );
    default:
      return '';
  }
}

/** A palette or theme swatch, doubling as the probe for its own role. */
function roleChip(name) {
  return `<span class="palette-chip">${probe(name, 'background-color', `<span style="background: var(${esc(name)})"></span>`)}</span>`;
}

export function tokensPage(tokenModel) {
  const toc = [];
  const parts = [];

  parts.push('<div class="prose">');
  parts.push('<p class="eyebrow">Foundations</p>');
  parts.push('<h1>Design tokens</h1>');
  parts.push(
    `<p class="lede">${tokenModel.names.length} semantic custom properties, every one of them prefixed <code>--aui-</code> and named for a role rather than a hue -- because a colour name lies the moment it is themed. Each has a literal default, so a host that maps nothing still renders something visible instead of nothing at all.</p>`,
  );
  parts.push('<ul class="meta-row">');
  parts.push(chip('package', tokenModel.packageName));
  parts.push(chip('tokens', String(tokenModel.names.length)));
  parts.push(chip('palettes', String(tokenModel.palettes.length)));
  parts.push(chip('grouping', tokenModel.groupingSource));
  parts.push('</ul>');
  parts.push(
    '<p>Two values are shown for every token. <b>Default</b> is the literal in <code>TOKEN_DEFAULTS</code> -- the contract. <b>Resolved</b> is what it computes to right now, under the theme selected in the header, read back from the live page: that is the only way to see through a <code>color-mix()</code>, a <code>light-dark()</code> or a <code>calc()</code>.</p>',
  );
  parts.push('</div>');

  /* --- Themes --- */
  parts.push(heading(2, 'Themes', toc));
  parts.push(
    '<div class="prose"><p>A theme block overrides only what changes, never the whole set, so a token always has a local definition before a host touches it. The surfaces and foreground below are live under each theme at once.</p></div>',
  );
  const themeShowcase = tokenModel.names.filter((name) =>
    /^--aui-(surface-|text$|text-soft|text-muted|color-primary$|color-success$|color-danger$|color-warning$|color-info$|line-)/.test(
      name,
    ),
  );
  parts.push('<div class="theme-strip">');
  for (const theme of ['light', 'dark', 'truedark']) {
    parts.push(`<section class="theme-card" data-theme="${esc(theme)}">`);
    parts.push(`<h3>data-theme="${esc(theme)}"</h3>`);
    parts.push('<div class="theme-body">');
    for (const name of themeShowcase) {
      parts.push('<div class="palette-row">');
      parts.push(`<dt>${roleChip(name)}</dt>`);
      parts.push(
        `<dd><b>${esc(name.replace('--aui-', ''))}</b><span data-token-live="${esc(name)}"></span></dd>`,
      );
      parts.push('</div>');
    }
    parts.push('</div>');
    parts.push('</section>');
  }
  parts.push('</div>');

  /* --- Palettes --- */
  parts.push(heading(2, 'Palettes', toc));
  parts.push(
    `<div class="prose"><p>The virtual colour. A component reads these ${tokenModel.paletteRoles.length} roles and never learns which palette it was handed; a host puts <code>[data-palette]</code> on any ancestor and custom properties inherit through every nested shadow root below it, so one attribute recolours a subtree. This is what stops status-pill, callout, badge and alert from being four near-identical components.</p><p>All ${tokenModel.palettes.length} palettes, plus the neutral base, are rendered live below -- the tinted steps are <code>color-mix()</code> derivations, so their resolved values change with the theme.</p></div>`,
  );
  parts.push('<div class="palette-grid">');
  for (const palette of [null, ...tokenModel.palettes]) {
    parts.push(
      palette
        ? `<section class="palette-col" data-palette="${esc(palette)}">`
        : '<section class="palette-col">',
    );
    parts.push(
      `<h3>${esc(palette ?? 'neutral')}<span class="nav-tag">${esc(palette ? `[data-palette="${palette}"]` : 'no attribute')}</span></h3>`,
    );
    parts.push('<dl>');
    for (const role of tokenModel.paletteRoles) {
      parts.push('<div class="palette-row">');
      parts.push(`<dt>${roleChip(role)}</dt>`);
      parts.push(
        `<dd><b>${esc(role.replace('--aui-palette-', ''))}</b><span data-token-live="${esc(role)}"></span></dd>`,
      );
      parts.push('</div>');
    }
    parts.push('</dl>');
    parts.push('</section>');
  }
  parts.push('</div>');

  /* --- Groups --- */
  for (const group of tokenModel.groups) {
    parts.push(heading(2, group.title, toc));
    if (group.prose) parts.push(`<div class="prose"><p>${esc(group.prose)}</p></div>`);
    parts.push(
      table({
        caption: `${group.title} tokens`,
        head: ['Token', '', 'Default', 'Resolved'],
        rows: group.tokens.map((token) => [
          `<span class="token-name">${esc(token.name)}</span>${token.note ? `<span class="nav-tag">${esc(token.note)}</span>` : ''}`,
          specimen(token),
          `<span class="token-value">${esc(token.value)}</span>`,
          `<span class="token-resolved" data-token-live="${esc(token.name)}"></span>`,
        ]),
      }),
    );
  }

  /* --- Deprecated --- */
  const aliases = Object.entries(tokenModel.deprecatedAliases);
  if (aliases.length > 0) {
    parts.push(heading(2, 'Deprecated aliases', toc));
    parts.push(
      '<div class="prose"><p>Hue-named survivors. No component reads these; they exist so an older consumer still resolves to something.</p></div>',
    );
    parts.push(
      table({
        caption: 'Deprecated aliases',
        head: ['Alias', 'Resolves to'],
        rows: aliases.map(([alias, target]) => [
          `<span class="token-name">${esc(alias)}</span>`,
          `<span class="token-value">${esc(target)}</span>`,
        ]),
      }),
    );
  }

  return { body: join(parts), toc };
}

/* ------------------------------------------------------------------ *
 * Index
 * ------------------------------------------------------------------ */

/**
 * The landing hero: a real composed agent surface, not a picture of one.
 *
 * The whole claim this site makes is that these components compose into an
 * agent surface. Every version of this page before it opened on a text index
 * of 82 name-and-tag cards, and the first rendered component was 830px below
 * the fold -- so the page asserted the claim and demonstrated nothing.
 *
 * `composedHero` mounts the entries the claim is actually about inside ONE
 * `aui-surface-shell`, through the same `entry.render()` that drives every
 * other example on the site. It takes the list rather than naming it, so the
 * scene can gain its third component -- the tool call -- without this comment
 * or the caption below going stale. The
 * payloads are each entry's own catalog `previewProps`, so this stays a
 * projection of the build like the rest of the page: change a preview in the
 * component and the hero changes with it. An entry the catalog does not have
 * is recorded as a gap here rather than quietly dropped, because a hero
 * missing one of three components looks exactly like a hero that rendered all
 * three.
 */
function composedHero(model: { components: readonly { name: string; tagName: string; previewProps?: unknown }[] }, names: readonly string[], { label, state = 'ready' }: { label?: string; state?: string } = {}) {
  const byName = componentsByName(model.components ?? []);
  const present = names.filter((name) => byName.has(name));
  if (present.length === 0) {
    return note('gap', 'None of the components this hero composes are in the catalog, so it could not be rendered.');
  }
  const payload = Object.fromEntries(present.map((name) => [name, byName.get(name).previewProps ?? {}]));
  const missing = names.filter((name) => !byName.has(name));

  return join([
    '<div class="hero-surface" data-example',
    ` data-compose="${esc(present.join(','))}"`,
    ` data-state="${esc(state)}"`,
    label ? ` data-mount-label="${esc(label)}"` : '',
    '>',
    '<div class="example-stage" data-example-stage>',
    `<noscript>This is the real ${present
      .map((name) => byName.get(name).tagName)
      .join(', ')} composed in one surface shell, and it needs JavaScript. The catalog below is fully readable without it.</noscript>`,
    '</div>',
    `<script type="application/json" data-compose-props>${jsonScript(payload)}</script>`,
    '</div>',
    missing.length > 0
      ? note('gap', `The hero asked for ${esc(missing.join(', '))}, which the catalog does not publish.`)
      : '',
  ]);
}

/**
 * The rendered miniature on a catalog card.
 *
 * The catalog was 82 cards of name + tag + one sentence + three counts. A
 * component library's index is the one page where a reader is deciding WHICH
 * component, and a name is the least useful thing to decide it on -- so every
 * card now carries the component itself, mounted from its own preview payload
 * through the same `entry.render()` the component page uses.
 *
 * Three things make 82 live mounts on one page defensible:
 *
 * - They mount LAZILY, on intersection, so opening the page costs the ones
 *   above the fold and nothing else.
 * - Each is `inert` and `aria-hidden`. It is a picture of a component inside a
 *   link, and a picture must not put 82 components' worth of controls into the
 *   tab order or announce a second copy of every label to a screen reader. The
 *   name, tag and description beside it are the accessible content.
 * - CSS zoom gives the real component room to lay out and keeps its full height.
 */
function miniature(component) {
  const props = component.name === 'Avatar'
    ? { ...component.previewProps, name: 'Mina Cole', imageUrl: '', size: 'lg' }
    : component.previewProps ?? {};
  return join([
    `<span class="card-mini" data-example data-mini data-entry="${esc(component.name)}"`,
    ` data-state="ready" data-mount-label="catalog miniature" aria-hidden="true" inert>`,
    '<span class="example-stage" data-example-stage></span>',
    component.name === 'Avatar' ? `<span class="avatar-mini-name">${esc(props.name)}</span>` : '',
    `<script type="application/json" data-example-props>${jsonScript(props)}</script>`,
    '</span>',
  ]);
}

function catalogCard(component, hrefFor) {
  const parts = [];
  const summary = firstSentence(component.description);
  parts.push(
    `<a class="card" href="${esc(hrefFor(component))}" data-search-item="${esc(component.name)}" data-search-scope="index">`,
  );
  parts.push(`<h3>${esc(component.name)}</h3>`);
  parts.push(`<span class="card-tag">${esc(component.tagName)}</span>`);
  parts.push(summary ? `<p>${esc(summary)}</p>` : '<p><em>No description published.</em></p>');
  parts.push(miniature(component));
  parts.push('<span class="card-foot">');
  parts.push(`<span>${component.properties.length} props</span>`);
  parts.push(`<span>${(component.events ?? []).length} events</span>`);
  parts.push(`<span>${component.parts ? component.parts.length : '?'} parts</span>`);
  if (component.status && component.status !== 'stable') parts.push(`<span class="card-status">${esc(component.status)}</span>`);
  parts.push('</span>');
  parts.push('</a>');
  return join(parts);
}

function catalogSections(model, hrefFor, toc) {
  const parts = [];
  const categories = model.categories ?? [{ id: 'all', label: 'Components', blurb: '', components: model.components }];
  parts.push(heading(2, 'The catalog', toc, 'catalog'));
  parts.push(
    '<div class="prose"><p>Filter by component, task, or variant. Try “Unread presence”, then open UnreadDot and choose that variant. Use site search to search the catalog, docs, and plans together.</p></div>',
  );
  parts.push('<nav class="category-strip" aria-label="Categories">');
  for (const category of categories) {
    parts.push(
      `<a href="#${esc(category.id)}" data-search-scope="index" data-search-group-link="${esc(category.id)}">${esc(category.label)} <aui-badge class="nav-count" data-search-count="${esc(category.id)}" label="${esc(String(category.components.length))}" variant="subtle"></aui-badge></a>`,
    );
  }
  parts.push('</nav>');

  for (const category of categories) {
    parts.push(`<section class="category" id="${esc(category.id)}" data-search-group data-search-scope="index">`);
    toc.push({ id: category.id, text: category.label, level: 2 });
    parts.push(
      `<h2 class="category-title">${esc(category.label)} <span class="nav-count" data-search-count="${esc(category.id)}">${category.components.length}</span></h2>`,
    );
    if (category.blurb) parts.push(`<p class="category-blurb">${esc(category.blurb)}</p>`);
    parts.push('<div class="card-grid">');
    for (const component of category.components) {
      parts.push(catalogCard(component, hrefFor));
    }
    parts.push('</div>');
    parts.push('</section>');
  }
  return join(parts);
}

export function indexPage(model, hrefFor) {
  const toc = [];
  const parts = [];

  parts.push('<section class="hero" aria-labelledby="hero-heading">');
  parts.push('<div class="hero-copy">');
  parts.push('<aui-eyebrow class="hero-eyebrow" text="Agent UI Kit"></aui-eyebrow>');
  parts.push('<h1 id="hero-heading">Components for agent surfaces</h1>');
  parts.push(
    `<p class="lede">${model.components.length} components, one protocol-neutral catalog. Every component ships the ${model.requiredStates?.length ?? 5} designed states, declares its own styling surface as CSS Shadow Parts, and can be composed by browser, A2UI, MCP Apps and AG-UI hosts from the same manifest.</p>`,
  );
  parts.push('<div class="hero-actions">');
  parts.push('<a class="button button-primary" href="#catalog">Browse the catalog</a>');
  parts.push('<a class="button" href="playground.html">Open the playground</a>');
  parts.push('</div>');
  parts.push('<p><a href="starter/index.html">Try the first-component example</a> <span aria-hidden="true">·</span> <a href="../docs/components/using-components.html">Installation guide</a></p>');
  parts.push('</div>');

  parts.push('<div class="hero-stage">');
  const heroEntries = ['Transcript', 'ApprovalCard'];
  const heroPresent = heroEntries.filter((name) =>
    (model.components ?? []).some((component) => component.name === name),
  ).length;
  // Derived. A hardcoded "two catalog entries" would quietly become a lie the
  // moment the scene gains its third.
  parts.push(
    `<p class="hero-stage-caption">Live, in this page: one surface shell, ${heroPresent} catalog ${heroPresent === 1 ? 'entry' : 'entries'}, their own preview payloads.</p>`,
  );
  parts.push(composedHero(model, heroEntries, { label: 'landing hero' }));
  parts.push('</div>');
  parts.push('</section>');

  parts.push('<div class="prose">');
  parts.push(
    model.a11y
      ? `<p>Every one of them is swept by the accessibility guards on every gate run: <a href="accessibility.html">accessibility status</a> shows the rules, states and prop variants proven per component, and the commit each was last verified at.</p>`
      : '<p><a href="accessibility.html">Accessibility status</a> per component.</p>',
  );
  parts.push('</div>');

  parts.push(catalogSections(model, hrefFor, toc));

  parts.push(heading(2, 'The contract', toc));
  parts.push('<div class="prose">');
  parts.push(
    '<p>These pages are generated, not written. Every name, type, default, event, part and line of state copy on this site is read out of the library\'s own build outputs at build time, so a page cannot describe a component the library no longer has -- and cannot omit one it just gained.</p>',
  );
  parts.push(
    table({
      caption: 'Catalog identity',
      head: ['Field', 'Value'],
      rows: [
        ['Catalog id', code(model.catalogId)],
        ['Schema version', code(String(model.schemaVersion))],
        ['Package version', code(model.packageVersion)],
        ['Components', code(String(model.components.length))],
      ],
    }),
  );
  parts.push(
    '<p>Renaming or removing anything in the catalog mints a new catalog id; adding a component or an optional prop is additive and does not.</p>',
  );
  parts.push('</div>');

  if (model.gaps.length > 0) {
    parts.push(heading(2, 'Catalog gaps found in this build', toc));
    parts.push('<div class="prose">');
    parts.push(
      '<p>Recorded rather than hidden. Each row is a fact a page wanted and the catalog could not supply.</p>',
    );
    const byKind = new Map();
    for (const gap of model.gaps) {
      if (!byKind.has(gap.kind)) byKind.set(gap.kind, []);
      byKind.get(gap.kind).push(gap);
    }
    parts.push(
      table({
        caption: 'Catalog gaps',
        head: ['Missing', 'Components', 'Detail'],
        rows: [...byKind.entries()].map(([kind, gaps]) => [
          esc(kind),
          code(String(gaps.length)),
          esc(
            [...new Set(gaps.map((gap) => `${gap.component}${gap.detail ? ` (${gap.detail})` : ''}`))]
              .slice(0, 12)
              .join(', '),
          ),
        ]),
      }),
    );
    parts.push('</div>');
  }

  return { body: join(parts), toc };
}
