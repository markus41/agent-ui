/**
 * The smallest HTML-building layer that keeps generated markup safe.
 *
 * Every string that reaches a page goes through `esc()` unless it was built
 * by one of the helpers here. The generator interpolates catalog text --
 * descriptions, prop docs, state copy -- straight into markup, and that text
 * legitimately contains quotes and angle brackets (`Use "line" or "area"`,
 * `<AuiToggle />`). Escaping at the boundary is what keeps a docs page from
 * being a rendering bug the first time someone documents a tag name.
 */

const ENTITIES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapes text for both element content and double-quoted attribute values. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ENTITIES[ch]);
}

/**
 * Serialises data for a `<script type="application/json">` block.
 *
 * The type matters: the browser never executes the block, it is read back
 * with `JSON.parse(el.textContent)`. That removes the whole class of
 * JavaScript-source hazards -- chiefly U+2028, which is a line terminator in
 * a script body but ordinary text inside JSON -- and leaves exactly one real
 * hazard: the literal text `</script>` inside a string, which closes the
 * element early and spills the rest of the payload into the page as content.
 * Rewriting the angle brackets to their JSON `\uXXXX` form keeps the parsed
 * value byte-identical while never emitting the closing token.
 */
export function jsonScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

/** Joins fragments, dropping the nullish ones so callers can inline conditionals. */
export function join(parts, separator = '\n') {
  return parts.filter((part) => part !== null && part !== undefined && part !== '').join(separator);
}

/**
 * A stable, URL-safe id for a heading.
 *
 * Derived from the heading text rather than assigned by counter so the
 * table-of-contents anchors, the scroll-spy targets, and any link someone
 * copies out of the address bar all survive a page regaining or losing an
 * unrelated section.
 */
export function slug(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Renders a `<table>` inside its own horizontal scroll container.
 *
 * `tabindex="0"` on the scroller is not decoration: a region that scrolls
 * only by pointer is unreachable by keyboard, so a wide props table would
 * hide its own right-hand columns from anyone not using a mouse.
 */
export function table({ head, rows, caption }) {
  if (rows.length === 0) return '';
  return join([
    '<div class="scroll-x" tabindex="0" role="region"' +
      (caption ? ` aria-label="${esc(caption)}"` : '') +
      '>',
    '<table>',
    '<thead><tr>' + head.map((cell) => `<th scope="col">${cell}</th>`).join('') + '</tr></thead>',
    '<tbody>',
    ...rows.map((cells) => '<tr>' + cells.map((cell) => `<td>${cell}</td>`).join('') + '</tr>'),
    '</tbody>',
    '</table>',
    '</div>',
  ]);
}

/** A short inline code span. */
export function code(text) {
  return `<code>${esc(text)}</code>`;
}

/** A callout used wherever the catalog could not answer a question. */
export function note(kind, body) {
  return `<p class="note note-${esc(kind)}">${body}</p>`;
}
