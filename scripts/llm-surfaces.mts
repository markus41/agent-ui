/**
 * Generates the LLM-facing surfaces derived from the catalog: `llms.txt`, the
 * `agent-ui` skill, and the `AGENTS.md` fragment consumers paste into their
 * own project. All three are a projection of `catalog.json` (plus the token
 * contract) — never a hand-maintained parallel description of it.
 */

const TOKEN_IMPORT = "@ahling_dev/agent-ui-tokens/root.css";

function sortedComponents(catalog) {
  return [...catalog.components].sort((left, right) => left.tagName.localeCompare(right.tagName));
}

function componentImportPath(component) {
  const directory = component.tagName.slice('aui-'.length);
  return `@ahling_dev/agent-ui-core/components/${directory}`;
}

function componentDocsHref(component) {
  return `docs-site/dist/components/${component.tagName}.html`;
}

/** First sentence of an LLM-facing description, so the index stays scannable. */
function firstSentence(text) {
  const trimmed = (text ?? '').trim();
  const match = /^(.*?[.!?])(\s|$)/.exec(trimmed);
  return (match ? match[1] : trimmed).replace(/\s+/g, ' ');
}

/** Recipes sorted by name, same order `dist/recipes.json` ships in. */
function sortedRecipes(recipes) {
  return [...(recipes ?? [])].sort((left, right) => left.name.localeCompare(right.name));
}

/** One deterministic line per recipe: name, title, summary, the tags it composes. */
function recipeLine(recipe) {
  return `- ${recipe.name}: ${recipe.title} | ${recipe.summary} | uses: ${recipe.uses.join(', ')}`;
}

/** One deterministic line per entry: tag, description, optional guidance fields, import, docs. */
function entryLine(component) {
  const segments = [`- ${component.tagName}: ${firstSentence(component.description)}`];
  // Read defensively: `whenToUse`/`doNotUse`/`alternatives` are optional
  // catalog fields another branch is introducing; entries lacking them still
  // produce a complete, valid line.
  if (typeof component.whenToUse === 'string' && component.whenToUse.trim()) {
    segments.push(`whenToUse: ${component.whenToUse.trim()}`);
  }
  if (typeof component.doNotUse === 'string' && component.doNotUse.trim()) {
    segments.push(`doNotUse: ${component.doNotUse.trim()}`);
  }
  if (Array.isArray(component.alternatives) && component.alternatives.length > 0) {
    segments.push(`alternatives: ${component.alternatives.join(', ')}`);
  }
  segments.push(`import: ${componentImportPath(component)}`);
  segments.push(`docs: ${componentDocsHref(component)}`);
  return segments.join(' | ');
}

/** `llms.txt`: one line per catalog entry, plus the facts an agent needs before importing any of them. */
export function llmsTxt(catalog, recipes = []) {
  if (!Array.isArray(catalog?.components)) {
    throw new Error('Cannot generate llms.txt from an incomplete core catalog.');
  }
  const components = sortedComponents(catalog);
  const recipeList = sortedRecipes(recipes);

  const lines = [
    '# agent-ui-kit — agent-ui component index',
    '',
    '> Generated from packages/core/dist/catalog.json. Do not edit by hand; regenerate with `pnpm build:packages`.',
    '',
    `Token prerequisite: import "${TOKEN_IMPORT}" once, before any component. Components read only`,
    '--aui-* custom properties and fall back to a literal value without it.',
    '',
    'Delivery modes: controlled (import a component, set typed properties), declarative (an A2UI',
    'payload mapped onto this same catalog), embedded (an MCP Apps widget bound to one component).',
    'See docs/README.md and docs-site/dist/index.html.',
    '',
    `## Components (${components.length})`,
    '',
    ...components.map(entryLine),
    '',
    ...(recipeList.length > 0
      ? [
          `## Recipes (${recipeList.length})`,
          '',
          '> Authored compositions of the catalog entries above (packages/core/dist/recipes.json).',
          '> One line per recipe: name, title, summary, the catalog tags it composes.',
          '',
          ...recipeList.map(recipeLine),
          '',
        ]
      : []),
  ];
  return `${lines.join('\n')}\n`;
}

/** The `agent-ui` skill: frontmatter plus how to pick and use one catalog entry. */
export function agentSkillMarkdown(catalog, recipes = []) {
  if (!Array.isArray(catalog?.components)) {
    throw new Error('Cannot generate SKILL.md from an incomplete core catalog.');
  }
  const components = sortedComponents(catalog);
  const recipeList = sortedRecipes(recipes);

  const lines = [
    '---',
    'name: agent-ui',
    'description: Load when building, reviewing, or generating UI for an agent surface with the Agent UI Kit component catalog — picking a component, wiring tokens, or choosing a delivery mode.',
    '---',
    '',
    '# Agent UI (Agent UI Kit)',
    '',
    `${components.length} Lit web components under one \`--aui-*\` token cascade, generated from`,
    '`packages/core/dist/catalog.json`. Read `../../llms.txt` (two directories up from this file, at',
    'the package `dist` root) for the one-line-per-entry index — description, import path, docs link,',
    'and `whenToUse`/`doNotUse`/`alternatives` where set.',
    '',
    '## Picking an entry',
    '',
    '1. Scan `llms.txt` for a tag whose description matches the surface being built.',
    '2. Prefer an entry whose `whenToUse` names this situation, and skip one whose `doNotUse` does.',
    '3. Open its documentation page (linked per entry) for the full prop and event contract before wiring it up.',
    '',
    '## The three delivery modes',
    '',
    '- **Controlled** — a host page imports a component and sets typed properties directly.',
    '- **Declarative (A2UI)** — an agent emits an A2UI payload; the runtime validates it and maps it onto the same catalog.',
    '- **Embedded (MCP Apps)** — an MCP server binds one component inside a sandboxed `ui://` widget.',
    '',
    'Every mode renders the same components under the same tokens.',
    '',
    '## The consent boundary',
    '',
    'Only `aui-action-card` may gate an action a person must agree to in an ordinary controlled or',
    'declarative page — its confirm/decline controls stay host-owned light DOM, so no custom-element',
    'failure removes them. `aui-tool-call-card`\'s `awaiting-approval` and `declined` phases render',
    'shadow-DOM approval controls and are for embedded MCP Apps only, where the iframe is the trust',
    'boundary — never use them in an ordinary page.',
    '',
    '## The five states',
    '',
    'Every component that renders data supports `loading`, `streaming`, `empty`, `error`, `offline`',
    '(plus the implicit `ready`). Set the matching `state` prop; never leave a surface with no state.',
    '',
    '## The token rule',
    '',
    `Import \`${TOKEN_IMPORT}\` once, before any component. Components consume only \`--aui-*\``,
    'custom properties, each with a literal fallback — never a raw color, duration, or easing.',
    '',
    `## Entry index (${components.length})`,
    '',
    ...components.map((component) => `- ${component.tagName} — ${componentImportPath(component)}`),
    '',
    ...(recipeList.length > 0
      ? [
          '## Recipes',
          '',
          'Authored compositions of the entries above — how they go together, not just which one to',
          `pick. ${recipeList.length} shipped, in \`@ahling_dev/agent-ui-core/recipes\` and`,
          '`../../recipes.json` (two directories up from this file, at the package `dist` root):',
          '',
          'Start with `prepare_surface` (intent, mode, optional preferences) for a versioned handoff',
          'containing recipe usage, selection reasons, event contracts and host requirements.',
          'A needs-selection result requires choosing an explicit recipe; prepared does not mean executed.',
          'Older servers: use `search_recipes` and `get_recipe`, then `render_recipe` with the chosen variant',
          'and html, a2ui or effect mode. Keep packageVersion, catalogId, imports and bound data.',
          'For simultaneous A2UI instances, pass a unique surfaceId. Choose style separately with',
          '`theme_overrides`; the host owns data, action handlers and support for chat widgets.',
          '',
          ...recipeList.map(recipeLine),
          '',
        ]
      : []),
  ];
  return `${lines.join('\n')}\n`;
}

/** Fail closed if `llms.txt` or the skill drops a catalog entry. */
export function assertLlmSurfaces({ catalog, llms, skill }) {
  for (const component of catalog.components) {
    if (!llms.includes(component.tagName)) {
      throw new Error(`llms.txt is missing ${component.tagName}.`);
    }
    if (!skill.includes(component.tagName)) {
      throw new Error(`SKILL.md entry index is missing ${component.tagName}.`);
    }
  }
}

/** A short block a consumer pastes into its own `AGENTS.md`. */
export function agentsFragmentMarkdown(catalog) {
  if (!Array.isArray(catalog?.components)) {
    throw new Error('Cannot generate AGENTS.fragment.md from an incomplete core catalog.');
  }
  const count = catalog.components.length;

  const lines = [
    '## Agent UI (Agent UI Kit)',
    '',
    `Component catalog: \`@ahling_dev/agent-ui-core/catalog.json\` — ${count} components, one entry per`,
    '`<aui-*>` custom element. Generated; never edit it by hand.',
    '',
    'Import pattern: one component per subpath, e.g.',
    "`import '@ahling_dev/agent-ui-core/components/stat-tile'`. Import",
    `\`${TOKEN_IMPORT}\` first, before any component.`,
    '',
    'Rule: components consume only `--aui-*` custom properties, always with a literal fallback —',
    'never a raw color, duration, or easing anywhere a Agent UI Kit component is styled.',
    '',
    'For which component to pick, read the `agent-ui` skill at',
    '`node_modules/@ahling_dev/agent-ui-core/dist/skills/agent-ui/SKILL.md` and the index at',
    '`node_modules/@ahling_dev/agent-ui-core/dist/llms.txt`.',
    '',
  ];
  return `${lines.join('\n')}\n`;
}
