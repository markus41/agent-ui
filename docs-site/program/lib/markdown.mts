/**
 * Markdown to site HTML. One concern: turn a repository document into the
 * body of a page, with links that point at the right place on the site, GFM
 * alerts as callouts, labelled code blocks, and a table of contents.
 */

import { posix } from 'node:path';
import { Marked } from 'marked';
import { esc, slug } from '../../lib/html.mts';
import { ORG_URL, REPO_URL, linkTo, routeFor, externalAnchor } from './site-map.mts';

const current = { sourceRel: '', pageHref: '', toc: [], seen: new Set() };

function uniqueId(text) {
  const base = slug(text) || 'section';
  let id = base;
  let n = 2;
  while (current.seen.has(id)) id = `${base}-${n++}`;
  current.seen.add(id);
  return id;
}

/** A link in a repository document, rewritten for the site. */
export function rewriteHref(href, sourceRel, pageHref) {
  if (!href || /^(?:[a-z]+:|#|\/\/)/i.test(href)) return href;
  const [path, hash] = href.split('#');
  const anchor = hash ? `#${hash}` : '';
  if (!path) return href;
  const resolved = posix.normalize(posix.join(posix.dirname(sourceRel), path));
  const route = routeFor(resolved);
  if (route) return linkTo(pageHref, route) + anchor;
  if (resolved.startsWith('../')) {
    const [repo, ...rest] = resolved.slice(3).split('/');
    return rest.length ? `${ORG_URL}/${repo}/blob/HEAD/${rest.join('/')}${anchor}` : `${ORG_URL}/${repo}`;
  }
  return `${REPO_URL}/blob/main/${resolved}${anchor}`;
}

/**
 * A Mermaid fence becomes a figure the page script renders in the browser
 * with the site's own tokens; the source stays readable if scripting is off
 * or the renderer cannot load. GitHub renders the same fence natively.
 */
export function diagram(source) {
  const title = source.match(/^\s*accTitle:\s*([^\r\n]+)/mu)?.[1]?.trim();
  if (title) {
    const label = esc(title);
    return `<figure class="diagram diagram-readable" data-diagram tabindex="0" aria-label="${label}"><pre class="mermaid" role="img" aria-label="${label}">${esc(source.trim())}</pre></figure>\n`;
  }
  return `<figure class="diagram" data-diagram><pre class="mermaid" role="img" aria-label="Diagram">${esc(source.trim())}</pre></figure>\n`;
}

const md = new Marked({ gfm: true });
md.use({
  renderer: {
    heading({ tokens, depth }) {
      const html = this.parser.parseInline(tokens);
      const plain = tokens.map((t) => 'text' in t ? t.text : t.raw).join('');
      const id = uniqueId(plain);
      if (depth >= 2 && depth <= 3) current.toc.push({ id, text: plain, level: depth });
      return `<h${depth} id="${id}">${html}</h${depth}>\n`;
    },
    link({ href, title, tokens }) {
      const html = this.parser.parseInline(tokens);
      const out = rewriteHref(href, current.sourceRel, current.pageHref);
      // Rendered HTML only: a link that resolves into this (private) repo or
      // org renders as plain text instead of a promise that 404s for a
      // visitor without access. The raw .md twins keep the real GitHub URL
      // (rewriteMarkdownLinks below) -- they're read as text by agents, not
      // clicked, and preserving the real source location there costs nothing.
      return externalAnchor(out, html, { title });
    },
    blockquote({ tokens }) {
      const body = this.parser.parse(tokens);
      const alert = body.match(/^<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br>)?\s*/);
      if (!alert) return `<blockquote>${body}</blockquote>\n`;
      const kind = alert[1];
      const label = kind.charAt(0) + kind.slice(1).toLowerCase();
      return `<aside class="note note-callout note-${kind.toLowerCase()}" role="note"><p><strong class="note-kind">${label}</strong> ${body.slice(alert[0].length)}</aside>\n`;
    },
    code({ text, lang }) {
      if (lang === 'mermaid') return diagram(text);
      const label = lang ? `<span class="code-lang">${esc(lang)}</span>` : '';
      return `<div class="code-block">${label}<pre tabindex="0"><code${lang ? ` class="language-${esc(lang)}"` : ''}>${esc(text)}</code></pre></div>\n`;
    },
  },
});

/** @returns {{ html: string, toc: Array<{id: string, text: string, level: number}> }} */
export function renderMarkdown(source, sourceRel, pageHref) {
  current.sourceRel = sourceRel;
  current.pageHref = pageHref;
  current.toc = [];
  current.seen = new Set();
  const html = md.parse(source, { async: false });
  return {
    html: html
      .replace(/<table>/g, '<div class="scroll-x" tabindex="0" role="region"><table>')
      .replace(/<\/table>/g, '</table></div>'),
    toc: current.toc,
  };
}

export function titleOf(source, fallback) {
  const m = source.match(/^#\s+(.+?)\s*$/m);
  return m ? m[1].replace(/`/g, '') : fallback;
}

/**
 * The Markdown twin of a repository document: the source with every relative
 * link pointing at the twin of its target on the site (or at GitHub when the
 * target is not published), so an agent can follow links without HTML.
 */
export function rewriteMarkdownLinks(source, sourceRel, pageHref) {
  return source.replace(/(\]\()([^)\s]+)(\))/g, (whole, open, href, close) => {
    const out = rewriteHref(href, sourceRel, pageHref);
    if (/\.html(?=#|$)/.test(href) || /^(?:\.\.\/)*catalog\//.test(out)) {
      return `${open}${out}${close}`;
    }
    return `${open}${out.replace(/\.html(?=#|$)/, '.md')}${close}`;
  });
}
