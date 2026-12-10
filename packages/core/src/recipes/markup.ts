/**
 * A dependency-free parser for recipe markup.
 *
 * A recipe's `variants[].html` is deliberately narrow: nested `<aui-*>`
 * elements only, one `id` attribute per element, no text nodes, no plain HTML,
 * no attribute-encoded prop values. Every prop value lives in the variant's
 * `data` map, keyed by element id — a plain object a controlled consumer would
 * set as JS properties (`el.effects = [...]`), which is the only way to carry
 * an array or object prop at all since an HTML attribute can only ever be a
 * string. That split is what keeps this parser tiny: it only ever has to find
 * tag boundaries and `id="..."` attributes, never decode a prop value out of
 * markup.
 *
 * No jsdom, no linkedom, no new dependency: this file ships inside the
 * published `@ahling_dev/agent-ui-core` package (see `./index.ts`), and a
 * runtime DOM dependency there would break every consumer that does not
 * already have one installed. `packages/core/src/index.ts` already documents
 * the same constraint for the rest of this package.
 */

/**
 * The generic named-slot vocabulary the A2UI protocol recognizes
 * (`packages/a2ui/src/protocol.ts`, `A2UI_NAMED_CHILD_SLOTS`). A recipe child
 * that fills one of a parent's named slots — `aui-split-shell`'s `primary`
 * and `secondary`, for instance — carries a plain `slot="primary"` attribute,
 * exactly like light-DOM slot assignment in ordinary HTML.
 */
export const RECIPE_NAMED_SLOTS = [
  'primary',
  'secondary',
  'evidence',
  'actions',
  'free-text',
  'toolbar',
  'attachments',
  'send-glyph',
] as const;
export type RecipeNamedSlot = (typeof RECIPE_NAMED_SLOTS)[number];

export type RecipeNode = {
  readonly id: string;
  readonly tag: string;
  /** Which named slot of the PARENT this node fills. Absent means the default slot. */
  readonly slot?: RecipeNamedSlot;
  readonly children: readonly RecipeNode[];
};

const OPEN_OR_CLOSE_TAG =
  /<(\/)?([a-z][a-z0-9-]*)((?:\s+[a-z][a-z0-9-]*(?:=(?:"[^"]*"|'[^']*'))?)*)\s*\/?\s*>/g;
const ID_ATTRIBUTE = /\bid=(?:"([^"]*)"|'([^']*)')/;
const SLOT_ATTRIBUTE = /\bslot=(?:"([^"]*)"|'([^']*)')/;

function extractId(attributes: string, tag: string): string {
  const match = ID_ATTRIBUTE.exec(attributes);
  const id = match?.[1] ?? match?.[2];
  if (!id) {
    throw new Error(`recipe markup: <${tag}> has no id attribute — every element must carry one.`);
  }
  return id;
}

function extractSlot(attributes: string, tag: string): RecipeNamedSlot | undefined {
  const match = SLOT_ATTRIBUTE.exec(attributes);
  const slot = match?.[1] ?? match?.[2];
  if (slot === undefined) return undefined;
  if (!(RECIPE_NAMED_SLOTS as readonly string[]).includes(slot)) {
    throw new Error(
      `recipe markup: <${tag}> has slot="${slot}", which is not one of ${RECIPE_NAMED_SLOTS.join(', ')}.`,
    );
  }
  return slot as RecipeNamedSlot;
}

/**
 * Parses recipe markup into one tree, rooted at the single element whose
 * `id="root"` — the id the A2UI runtime always looks for (`runtime.ts` reads
 * `surface.nodes.get('root')`), so every recipe uses the same id as its
 * top-level anchor in both delivery modes.
 */
export function parseRecipeMarkup(html: string): RecipeNode {
  type Frame = { tag: string; id: string; slot: RecipeNamedSlot | undefined; children: RecipeNode[] };
  const stack: Frame[] = [];
  let root: RecipeNode | undefined;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  OPEN_OR_CLOSE_TAG.lastIndex = 0;

  while ((match = OPEN_OR_CLOSE_TAG.exec(html)) !== null) {
    const between = html.slice(lastIndex, match.index);
    if (between.trim().length > 0) {
      throw new Error(
        `recipe markup contains a text node ("${between.trim().slice(0, 40)}") — ` +
          'only nested catalog elements are allowed.',
      );
    }
    lastIndex = OPEN_OR_CLOSE_TAG.lastIndex;

    const [, closing, tag, attributes] = match;
    if (closing) {
      const frame = stack.pop();
      if (!frame || frame.tag !== tag) {
        throw new Error(`recipe markup: unmatched closing tag </${tag}>.`);
      }
      const node: RecipeNode = {
        id: frame.id,
        tag: frame.tag,
        ...(frame.slot ? { slot: frame.slot } : {}),
        children: frame.children,
      };
      const parent = stack[stack.length - 1];
      if (parent) {
        parent.children.push(node);
      } else {
        if (root) {
          throw new Error('recipe markup must have exactly one root element.');
        }
        root = node;
      }
      continue;
    }

    const id = extractId(attributes ?? '', tag!);
    const slot = extractSlot(attributes ?? '', tag!);
    const selfClosing = match[0].trimEnd().endsWith('/>');
    if (selfClosing) {
      const node: RecipeNode = { id, tag: tag!, ...(slot ? { slot } : {}), children: [] };
      const parent = stack[stack.length - 1];
      if (parent) {
        parent.children.push(node);
      } else {
        if (root) {
          throw new Error('recipe markup must have exactly one root element.');
        }
        root = node;
      }
      continue;
    }

    stack.push({ tag: tag!, id, slot, children: [] });
  }

  const tail = html.slice(lastIndex);
  if (tail.trim().length > 0) {
    throw new Error(`recipe markup contains a trailing text node ("${tail.trim().slice(0, 40)}").`);
  }
  if (stack.length > 0) {
    throw new Error(`recipe markup: unclosed tag <${stack[stack.length - 1]!.tag}>.`);
  }
  if (!root) {
    throw new Error('recipe markup contains no element.');
  }
  if (root.id !== 'root') {
    throw new Error(`recipe markup's top-level element must have id="root", found id="${root.id}".`);
  }
  if (root.slot) {
    throw new Error('recipe markup: the root element cannot carry a slot attribute.');
  }
  return root;
}

/** Every node in the tree, pre-order (parent before children). */
export function flattenRecipeMarkup(root: RecipeNode): readonly RecipeNode[] {
  const out: RecipeNode[] = [];
  const visit = (node: RecipeNode): void => {
    out.push(node);
    for (const child of node.children) visit(child);
  };
  visit(root);
  return out;
}

/** The distinct set of tags used anywhere in the tree. */
export function tagsOf(root: RecipeNode): ReadonlySet<string> {
  return new Set(flattenRecipeMarkup(root).map((node) => node.tag));
}
