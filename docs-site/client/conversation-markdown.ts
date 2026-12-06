import { Marked, type Token, type Tokens } from 'marked';
import katex from 'katex';

const markdown = new Marked({
  extensions: [
    {
      name: 'blockMath',
      level: 'block',
      tokenizer(source) {
        const match = /^\$\$[ \t]*\n([\s\S]+?)\n\$\$[ \t]*(?:\n|$)/.exec(source);
        if (match) return { type: 'blockMath', raw: match[0], text: match[1] };
      },
    },
    {
      name: 'inlineMath',
      level: 'inline',
      start(source) { return source.indexOf('$'); },
      tokenizer(source) {
        const match = /^\$([^$\s][^$\n]*?)\$(?![\d$])/.exec(source);
        if (match) return { type: 'inlineMath', raw: match[0], text: match[1] };
      },
    },
  ],
});

function math(token: Token, displayMode: boolean) {
  const node = document.createElement(displayMode ? 'div' : 'span');
  const text = 'text' in token ? String(token.text) : token.raw;
  try {
    katex.render(text, node, { displayMode, output: 'mathml', trust: false, maxExpand: 100 });
  } catch {
    node.textContent = token.raw;
  }
  return node;
}

function isCode(token: Token): token is Tokens.Code {
  return token.type === 'code' && typeof token.text === 'string' && (token.lang === undefined || typeof token.lang === 'string');
}

type Block = { element: HTMLElement; token: Token; update?: (value: Tokens.Code) => void };

function safeDestination(href: string) {
  try {
    const url = new URL(href, location.href);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch {
    // Keep the label when there is no safe navigation target.
  }
}

function content(token: Token) {
  if ('tokens' in token && Array.isArray(token.tokens)) return token.tokens.map(tokenNode);
  return [document.createTextNode('text' in token ? String(token.text) : token.raw)];
}

function elementWith(tag: string, children: Node[]) {
  const element = document.createElement(tag);
  element.append(...children);
  return element;
}

const tags = {
  blockquote: 'blockquote', paragraph: 'p', em: 'em', strong: 'strong',
  del: 'del', codespan: 'code', list_item: 'li',
};

function tableRows(cells: Tokens.TableCell[][], tag: 'th' | 'td') {
  return cells.map(row => elementWith('tr', row.map(cell => {
    const element = elementWith(tag, cell.tokens.map(tokenNode));
    if (tag === 'th') element.setAttribute('scope', 'col');
    return element;
  })));
}

function table(token: { header: Tokens.TableCell[]; rows: Tokens.TableCell[][] }) {
  const head = elementWith('thead', tableRows([token.header], 'th'));
  const body = elementWith('tbody', tableRows(token.rows, 'td'));
  const container = elementWith('div', [elementWith('table', [head, body])]);
  container.className = 'conversation-overflow';
  container.tabIndex = 0;
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', 'Reply table');
  return container;
}

function link(token: Token, destination: string) {
  const href = safeDestination(destination);
  const node = elementWith(href ? 'a' : 'span', content(token));
  if (node instanceof HTMLAnchorElement) node.href = href;
  return node;
}

function tokenNode(token: Token): Node {
  if (Object.hasOwn(tags, token.type)) return elementWith(tags[token.type], content(token));
  switch (token.type) {
    case 'heading': return elementWith('h' + Math.min(token.depth + 3, 6), content(token));
    case 'link': return typeof token.href === 'string' ? link(token, token.href) : elementWith('span', content(token));
    case 'image': return typeof token.href === 'string' ? link(token, token.href) : document.createTextNode(token.raw);
    case 'table': return table({ header: token.header, rows: token.rows });
    case 'list': return elementWith(token.ordered ? 'ol' : 'ul', token.items.map(tokenNode));
    case 'br': return document.createElement('br');
    case 'hr': return document.createElement('hr');
    case 'inlineMath': return math(token, false);
    case 'blockMath': return math(token, true);
    default: return document.createTextNode('text' in token ? String(token.text) : token.raw);
  }
}

function toggle(label: string, after: (enabled: boolean) => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    const enabled = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(enabled));
    after(enabled);
  });
  return button;
}

function codeBlock(token: Tokens.Code): Block {
  const language = document.createElement('span');
  const code = document.createElement('code');
  const output = elementWith('pre', [code]);
  output.tabIndex = 0;
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'Copy code';
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  let value = '';
  let numbered = false;
  const paint = () => {
    if (!numbered) {
      code.textContent = value;
      return;
    }
    code.replaceChildren(...value.split('\n').map((line, index) => {
      const number = elementWith('span', [document.createTextNode(String(index + 1))]);
      number.setAttribute('aria-hidden', 'true');
      return elementWith('span', [number, document.createTextNode(line)]);
    }));
  };
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(value);
      status.textContent = 'Code copied.';
    } catch {
      status.textContent = 'Clipboard unavailable. Select the code to copy it.';
    }
  });
  const wrap = toggle('Wrap', enabled => output.classList.toggle('is-wrapped', enabled));
  const number = toggle('Line numbers', enabled => {
    numbered = enabled;
    paint();
  });
  const expand = toggle('Expand code', enabled => output.classList.toggle('is-expanded', enabled));
  expand.hidden = true;
  const controls = elementWith('div', [language, copy, wrap, number, expand, status]);
  controls.className = 'conversation-code-controls';
  const element = elementWith('div', [controls, output]);
  element.className = 'conversation-code';
  const update = (next: Tokens.Code) => {
    value = next.text;
    language.textContent = next.lang?.split(/\s/, 1)[0] || 'Text';
    expand.hidden = value.split('\n').length <= 10;
    paint();
  };
  update(token);
  return { token, element, update };
}

function createBlock(token: Token): Block {
  if (isCode(token)) return codeBlock(token);
  return { token, element: elementWith('div', [tokenNode(token)]) };
}

function updateBlock(parent: HTMLElement, blocks: Block[], token: Token, index: number) {
  const previous = blocks[index];
  if (previous && JSON.stringify(previous.token) === JSON.stringify(token)) return;
  if (isCode(token) && previous?.update) {
    previous.update(token);
    previous.token = token;
    return;
  }
  const next = createBlock(token);
  blocks[index] = next;
  if (previous) previous.element.replaceWith(next.element);
  else parent.append(next.element);
}

export function markdownPart(parent: HTMLElement) {
  const blocks: Block[] = [];
  let source = '';
  return (delta: string) => {
    source += delta;
    const tokens = markdown.lexer(source).filter(token => token.type !== 'space');
    tokens.forEach((token, index) => updateBlock(parent, blocks, token, index));
    for (const block of blocks.splice(tokens.length)) block.element.remove();
  };
}
