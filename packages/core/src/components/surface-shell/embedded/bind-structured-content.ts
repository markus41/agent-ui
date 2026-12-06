/**
 * Binds a tool result's `structuredContent` onto the catalog element the
 * built ui:// document slots inside `<aui-surface-shell>`.
 *
 * Without this the built widget is inert: the shell flips to `ready` and
 * reveals its slot, and the component inside it renders its own empty state
 * forever because nothing ever set a property on it. The host sends data, not
 * markup, so something has to be the seam between the two -- and the seam has
 * to be data-driven, because the whole point of the manifest is that no
 * component is wired by hand.
 *
 * The property names come from the element's own Lit metadata rather than
 * from a table shipped alongside it. `elementProperties` is the same map the
 * catalog build reads to emit `catalog.json` (see scripts/catalog.mts),
 * so a widget binds exactly the declared public properties of the component
 * it carries, and a renamed property cannot silently keep binding the old
 * name. Keys with no matching declared property are ignored rather than
 * assigned: an arbitrary key from a remote payload landing on an element is
 * how a payload starts overwriting `innerHTML`, `onclick` or a prototype
 * member.
 */

type ReactiveProperty = { readonly state?: boolean; readonly attribute?: unknown };
type ReactiveConstructor = { readonly elementProperties?: ReadonlyMap<string, ReactiveProperty> };

/**
 * The public reactive properties declared by this element's class. `state:
 * true` entries are internal reactive state, not public contract, so they are
 * excluded exactly as the catalog build excludes them.
 */
export function declaredElementProperties(element: Element): readonly string[] {
  const properties = (element.constructor as ReactiveConstructor | undefined)?.elementProperties;
  if (!(properties instanceof Map)) return [];
  const names: string[] = [];
  for (const [name, options] of properties) {
    if (typeof name === 'string' && options?.state !== true) names.push(name);
  }
  return names;
}

/**
 * The catalog element the document placed in the shell's default slot, if
 * any. The generic surface document has none, and a host that drives the
 * shell directly is still a supported shape, so an absent child is normal.
 */
export function findSlottedComponent(shell: Element | null | undefined): Element | null {
  if (!shell) return null;
  for (const child of shell.children) {
    if (child.localName.startsWith('aui-')) return child;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The spec's `CallToolResult.structuredContent`. A bare result with no
 * structured half is not an error -- it just carries nothing to bind.
 */
export function readStructuredContent(payload: unknown): Record<string, unknown> | undefined {
  if (!isRecord(payload)) return undefined;
  const structured = payload['structuredContent'];
  return isRecord(structured) ? structured : undefined;
}

/** Assigns the declared subset of `structuredContent`; returns what it applied. */
export function bindStructuredContent(
  element: Element | null | undefined,
  structuredContent: Record<string, unknown> | undefined,
): readonly string[] {
  if (!element || !structuredContent) return [];
  const declared = new Set(declaredElementProperties(element));
  if (declared.size === 0) return [];
  const applied: string[] = [];
  for (const [name, value] of Object.entries(structuredContent)) {
    if (!declared.has(name) || value === undefined) continue;
    (element as unknown as Record<string, unknown>)[name] = value;
    applied.push(name);
  }
  return applied;
}

/**
 * The single call site the embedded entry uses: find the slotted component,
 * pull the structured half out of the result, bind it.
 */
export function bindToolResult(
  shell: Element | null | undefined,
  payload: unknown,
): readonly string[] {
  return bindStructuredContent(findSlottedComponent(shell), readStructuredContent(payload));
}
