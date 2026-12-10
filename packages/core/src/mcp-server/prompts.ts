import type { JsonObject } from './types.js';

/**
 * `prompts/list` and `prompts/get`: two prompts that walk an agent through the
 * tool set above rather than leaving it to guess a call order. Prompts are
 * static text, generated once from this module — nothing here reads the
 * catalog, so they carry no `CatalogSource` dependency the way tools do.
 */

export interface PromptArgument {
  readonly name: string;
  readonly description: string;
  readonly required: boolean;
}

export interface PromptDefinition {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly arguments: readonly PromptArgument[];
}

export const MCP_PROMPTS: readonly PromptDefinition[] = [
  {
    name: 'build-surface',
    title: 'Build one agent surface',
    description: 'Reuse an authored recipe first, then fill gaps with validated catalog components. Carries the chosen variant, theme, and host delivery requirements into an app or chat surface.',
    arguments: [
      { name: 'intent', description: 'What the surface needs to do, in plain language.', required: true },
      { name: 'mode', description: 'Delivery mode: html, lit, a2ui, or effect. Defaults to html.', required: false },
    ],
  },
  {
    name: 'review-surface-accessibility',
    title: 'Review one surface for accessibility',
    description: 'A checklist prompt over one piece of markup: the five non-ready states, contrast, focus, and announcements.',
    arguments: [{ name: 'html', description: 'The markup to review.', required: true }],
  },
];

function buildSurfacePrompt(args: Readonly<Record<string, string>>): string {
  const intent = args['intent'] ?? '<describe what the surface needs to do>';
  const mode = args['mode'] ?? 'html';
  return [
    `Build a surface for: ${intent}`,
    '',
    `Start with \`prepare_surface\` using intent ${JSON.stringify(intent)} and mode ${JSON.stringify(mode === 'lit' ? 'html' : mode)}. It combines recipe selection, versioned usage, visual preferences, event contracts and host requirements without a gallery. A needs-selection result requires an explicit recipe choice after reviewing the candidates. A prepared result is a handoff, not an executed or validated application.`,
    'Use tools/list to check availability before invoking prepare_surface. Review the selected candidate against the requested outcome, then run its validation calls with the final bound data. In an older package without prepare_surface, use the individual recipe calls below; otherwise continue with the prepared handoff.',
    '',
    `First call \`search_recipes\` with intent ${JSON.stringify(intent)}, then \`get_recipe\` for the suitable design. Read its whenToUse, variants and states; choose the complete composition when it fits.`,
    `Call \`render_recipe\` with the recipe name, the exact variant, and mode ${JSON.stringify(mode === 'lit' ? 'html' : mode)}. Keep its packageVersion, catalogId, imports and stylesheet with the result. HTML includes separate bound data: attach it to the matching elements; do not discard it. Run Effect mounts inside a host-owned scope.`,
    'For A2UI, give each simultaneous instance a unique surfaceId and call `validate_a2ui_payload` on the returned messages. The host must support this catalog and the A2UI runtime. MCP Apps chat embeds additionally need a host that negotiates MCP Apps and serves the actual widget resource; metadata or an A2UI object alone does not display a widget. If the host cannot render the surface, return a text description and the usage code.',
    'Use `theme_overrides` for theme, density, fontFamily, radius and accent preferences, then `contrast_check` on the resulting foreground/background pairs. Keep visual preferences separate from recipe data and preserve user input while changing style. Connect UI actions to explicit host handlers; sample recipe data and buttons are not a working backend.',
    '',
    'For a component gap or a surface with no suitable recipe:',
    `1. Call \`search_components\` with intent ${JSON.stringify(intent)}. Read each hit's \`why\` — it names the fields and words that earned the rank — and pick the entry whose \`whenToUse\` actually matches, not merely the top score.`,
    '2. Call `get_component_schema` on the chosen tag. Read `props` for the JSON-schema-like contract, `slots` for supported composition regions, `states` for the copy all five non-ready states owe, and `parts` if the surface needs to style into the shadow tree.',
    `3. Call \`generate_usage\` with that tag, the props the surface needs, and mode ${JSON.stringify(mode)}. It validates the props against the entry's real schema before returning a snippet, so a rejected call means the props themselves are wrong, not the snippet.`,
    '4. If step 3 rejected the props, call `validate_props` directly to see every issue by field path, fix them, and retry step 3.',
    '5. Import `@ahling_dev/agent-ui-tokens/root.css` once before the component (or call `add_component` to have it added for you), and set an explicit state — never invent a state the schema does not declare.',
  ].join('\n');
}

function reviewAccessibilityPrompt(args: Readonly<Record<string, string>>): string {
  const html = args['html'] ?? '<paste the markup to review>';
  return [
    'Review this markup for accessibility against the catalog\'s own rules:',
    '',
    '```html',
    html,
    '```',
    '',
    'Check, and report a pass/fail with a reason for each:',
    '1. **All five non-ready states.** loading, streaming, empty, error, offline — does every stateful element declare an explicit `state`, with copy the component itself owns (never invented inline)?',
    '2. **Contrast.** Any inline colour or a `--aui-*` override — call `contrast_check` on foreground/background pairs actually used. 4.5:1 for normal text, 3:1 for large text (AA).',
    '3. **Focus.** Every interactive element reachable by keyboard, with a visible focus indicator (`--aui-focus-ring`, never suppressed); a dialog or overlay traps and restores focus.',
    '4. **Announcements.** A live region for state changes an assistive technology user would otherwise miss (streaming progress, an error surfacing, a completed action) — announced once, not twice.',
    '5. **Semantics.** Native elements over ARIA where one exists; ARIA only as a supplement, never a replacement for a `<button>`, `<dialog>`, `<select>`, or a table.',
  ].join('\n');
}

const RENDERERS: Readonly<Record<string, (args: Readonly<Record<string, string>>) => string>> = {
  'build-surface': buildSurfacePrompt,
  'review-surface-accessibility': reviewAccessibilityPrompt,
};

export interface PromptMessage {
  readonly role: 'user';
  readonly content: { readonly type: 'text'; readonly text: string };
}

export function renderPrompt(name: string, args: JsonObject): { readonly description: string; readonly messages: readonly PromptMessage[] } | undefined {
  const definition = MCP_PROMPTS.find((prompt) => prompt.name === name);
  const renderer = RENDERERS[name];
  if (!definition || !renderer) return undefined;
  const stringArgs: Record<string, string> = {};
  for (const argument of definition.arguments) {
    const value = args[argument.name];
    if (typeof value === 'string') stringArgs[argument.name] = value;
  }
  return {
    description: definition.description,
    messages: [{ role: 'user', content: { type: 'text', text: renderer(stringArgs) } }],
  };
}
