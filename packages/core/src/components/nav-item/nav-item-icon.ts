const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const SHAPES = new Set(['g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
const NUMERIC = new Set(['x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity', 'stroke-miterlimit']);
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const PATH = /^[MmLlHhVvCcSsQqTtAaZz\d\s.,eE+-]+$/;

function safeAttribute(name: string, value: string, root: boolean): boolean {
  if (NUMERIC.has(name)) return NUMBER.test(value) && Number.isFinite(Number(value)) && Math.abs(Number(value)) <= 4096;
  if (name === 'fill' || name === 'stroke') return value === 'none' || value === 'currentColor';
  if (name === 'stroke-linecap') return ['butt', 'round', 'square'].includes(value);
  if (name === 'stroke-linejoin') return ['miter', 'round', 'bevel'].includes(value);
  if (name === 'fill-rule' || name === 'clip-rule') return ['nonzero', 'evenodd'].includes(value);
  if (name === 'd') return value.length <= 4096 && PATH.test(value);
  if (name === 'points') return value.length <= 4096 && value.trim().split(/[\s,]+/).every((part) => NUMBER.test(part) && Math.abs(Number(part)) <= 4096);
  if (name === 'viewBox' && root) {
    const parts = value.trim().split(/[\s,]+/);
    return parts.length === 4 && parts.every((part) => NUMBER.test(part) && Math.abs(Number(part)) <= 4096) && Number(parts[2]) > 0 && Number(parts[3]) > 0;
  }
  return root && ((name === 'xmlns' && value === SVG_NAMESPACE) || (name === 'aria-hidden' && value === 'true') || (name === 'focusable' && value === 'false'));
}

/** Accept inert, bounded monochrome geometry; never connect the parsed document. */
export function createNavItemIcon(source: unknown): SVGSVGElement | null {
  if (typeof source !== 'string' || source.length === 0 || source.length > 8192 || /<!|<\?/.test(source)) return null;
  const parsed = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = parsed.documentElement;
  if (!root || root.localName !== 'svg' || ![null, SVG_NAMESPACE].includes(root.namespaceURI) || !root.hasAttribute('viewBox')) return null;
  const elements = [root, ...root.querySelectorAll('*')];
  if (elements.length > 64) return null;
  for (const element of elements) {
    if (element !== root && (!SHAPES.has(element.localName) || element.namespaceURI !== root.namespaceURI)) return null;
    if (element.attributes.length > 16) return null;
    for (const attribute of element.attributes) {
      if (!safeAttribute(attribute.name, attribute.value.trim(), element === root)) return null;
    }
    for (const node of element.childNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE && (node.nodeType !== Node.TEXT_NODE || node.textContent?.trim())) return null;
    }
  }
  const copy = (element: Element): SVGElement => {
    const target = document.createElementNS(SVG_NAMESPACE, element.localName);
    for (const attribute of element.attributes) {
      if (attribute.name !== 'xmlns') target.setAttribute(attribute.name, attribute.value.trim());
    }
    for (const child of element.children) target.append(copy(child));
    return target;
  };
  const icon = copy(root) as SVGSVGElement;
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  if (!icon.hasAttribute('fill')) icon.setAttribute('fill', 'none');
  if (!icon.hasAttribute('stroke')) icon.setAttribute('stroke', 'currentColor');
  return icon;
}
