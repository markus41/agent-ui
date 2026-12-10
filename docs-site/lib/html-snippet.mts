import { esc, jsonScript } from './html.mts';

type Attribute = { readonly attribute: string | null; readonly type: string | null };

function attributeValue(meta: Attribute | undefined, value: unknown) {
  if (!meta?.attribute) return undefined;
  if (value === true && meta.type === 'Boolean') return meta.attribute;
  if (typeof value === 'string' && (meta.type === 'String' || meta.type === null)) {
    return `${meta.attribute}="${esc(value)}"`;
  }
  if (typeof value === 'number' && meta.type === 'Number') {
    return `${meta.attribute}="${value}"`;
  }
  return undefined;
}

type Example = {
  readonly tagName: string;
  readonly componentImport?: string;
  readonly acceptsChildren?: boolean;
  readonly attributes?: Readonly<Record<string, Attribute>>;
};

export function renderHtmlSnippet(example: Example, props: Readonly<Record<string, unknown>>) {
  const attributes: string[] = [];
  const assignments: string[] = [];
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) continue;
    const attribute = attributeValue(example.attributes?.[name], value);
    if (attribute) attributes.push(attribute);
    else assignments.push(`el.${name} = ${jsonScript(value)};`);
  }

  const tag = example.tagName;
  const attributeBlock = attributes.length ? `\n  ${attributes.join('\n  ')}\n` : '';
  const children = example.acceptsChildren ? '\n  <span>Your content</span>\n' : '';
  const componentImport = example.componentImport ?? `@ahling_dev/agent-ui-core/components/${tag.replace(/^aui-/, '')}`;
  const script = [`import '${componentImport}';`];
  if (assignments.length) script.push('', `const el = document.querySelector('${tag}');`, ...assignments);
  return `<${tag}${attributeBlock}>${children}</${tag}>\n\n<script type="module">\n${script.join('\n')}\n</script>`;
}
