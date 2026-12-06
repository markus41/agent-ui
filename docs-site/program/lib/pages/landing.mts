/** The site's front page. */

import { esc, join as lines } from '../../../lib/html.mts';
import { DOC_SECTIONS, REPO_URL, repoIsPublic, linkTo } from '../site-map.mts';
import { initialQueue } from '../../../../examples/first-component/review-queue.mjs';

const HOW_IT_FITS = `<figure class="kit-map" aria-labelledby="how-it-fits-together">
  <div><h3>Define once</h3><p>Component code and its catalog contract</p><p>Shared <code>--aui-*</code> theme tokens</p></div>
  <div><h3>Build from the catalog</h3><ul>
    <li><strong>Core</strong> · typed Lit elements</li>
    <li><strong>A2UI</strong> · declarative surfaces</li>
    <li><strong>MCP Apps</strong> · sandboxed <code>ui://</code> views</li>
    <li><strong>Docs</strong> · reference, playground, and checks</li>
  </ul></div>
  <div><h3>Connect the host</h3><p><strong>AG-UI</strong> turns run events into a snapshot.</p><p><strong>Effect</strong> scopes component mounts and listeners.</p></div>
</figure>`;

export function landingPage(site, pages) {
  const href = 'index.html';
  const to = (target) => linkTo(href, target);
  const usageGuide = to(pages.find((page) => page.rel === 'docs/components/usage-system.md').href);
  const card = (link, title, text) =>
    `<a class="card" href="${esc(link)}"><span class="card-title">${esc(title)}</span><span class="card-text">${esc(text)}</span></a>`;
  const pagesIn = (prefix) => pages.filter((p) => p.href.startsWith(prefix));

  const body = lines([
    '<div class="home-intro">',
    '<section class="hero">',
    '<div class="hero-copy">',
    '<h1 id="agent-ui-kit">Build agent interfaces with one catalog.</h1>',
    `<p class="lede">Use ${site.componentCount} Lit web components in your app, in an A2UI interface, or in an MCP App. The same <code>--aui-*</code> tokens style all three.</p>`,
    '<div class="hero-actions">',
    '<a class="button button-primary" href="catalog/recipes/">Try working examples</a>',
    '<a class="home-browse" href="catalog/index.html">Browse components</a>',
    '</div>',
    '</div>',
    '</section>',

    '<section class="review-example" aria-labelledby="document-review-example" data-review-queue>',
    '<h2 id="document-review-example">Document review example</h2>',
    '<p>Choose a team to see its sample review count.</p>',
    '<div class="review-example-controls">',
    `<div><span class="review-example-label" aria-hidden="true">Team</span><aui-select label="Team" size="lg">${esc(initialQueue.label)}</aui-select></div>`,
    `<aui-stat-tile label="Awaiting review" value="${initialQueue.count}" caption="${esc(initialQueue.label)}"><p>${initialQueue.count} awaiting review for ${esc(initialQueue.label)}.</p></aui-stat-tile>`,
    '</div>',
    '<p class="visually-hidden" role="status" data-review-status></p>',
    '<div class="review-example-links">',
    '<a href="catalog/starter/index.html">Open the starter</a>',
    '<a href="catalog/components/aui-select.html">Select</a>',
    '<a href="catalog/components/aui-stat-tile.html">StatTile</a>',
    '</div>',
    '</section>',
    '</div>',

    '<section class="landing-section">',
    '<h2 id="how-to-use-the-kit">How to use the kit</h2>',
    '<div class="prose">',
    '<ol>',
    '<li><strong>Choose by task.</strong> Use the <a href="catalog/index.html">catalog</a> to find a component for what people need to do.</li>',
    '<li><strong>Try a variant.</strong> Open the <a href="catalog/playground.html">playground</a> to test props and states. On narrow screens, put controls before results.</li>',
    `<li><strong>Connect your app.</strong> Follow the <a href="${esc(usageGuide)}">usage guide</a> to bind data, handle events, and keep consent in host-owned controls.</li>`,
    '</ol>',
    '<p>Ready to use a component? <a href="docs/components/using-components.html#install">Install the packages</a>.</p>',
    '</div>',
    '</section>',

    '<section class="landing-section">',
    '<h2 id="how-it-fits-together">How it fits together</h2>',
    HOW_IT_FITS,
    '</section>',

    '<section class="landing-section">',
    '<h2 id="sections">Sections</h2>',
    '<div class="card-grid">',
    card('catalog/playground.html', 'Playground', 'Change props, try states, and copy the resulting HTML.'),
    card('catalog/index.html', 'Catalog', 'Find live examples and reference details for every component.'),
    card('docs/index.html', 'Documentation', 'Find guides for your app, A2UI, streaming runs, and MCP Apps.'),
    card('reference/support.html', 'Support matrix', 'Check supported runtimes and protocol versions.'),
    card('reference/upgrading.html', 'Upgrading', 'Update the packages together.'),
    card(
      `${REPO_URL}${repoIsPublic() ? '' : '/issues'}`,
      'Repository',
      repoIsPublic()
        ? 'Source, issues and pull requests on GitHub.'
        : 'Request access to the private repository on GitHub.',
    ),
    '</div>',
    '</section>',

    '<section class="landing-section">',
    '<h2 id="documentation">Documentation</h2>',
    '<div class="directory">',
    ...DOC_SECTIONS.map((section) => {
      const items = pagesIn(`docs/${section.dir}/`).filter((p) => !p.href.endsWith('index.html'));
      return lines([
        '<details class="directory-group home-disclosure">',
        `<summary>${esc(section.label)}</summary>`,
        `<p>${esc(section.blurb)}</p>`,
        `<p><a href="docs/${esc(section.dir)}/index.html">${esc(section.label)} overview</a></p>`,
        items.length ? '<ul>' + items.map((p) => `<li><a href="${esc(to(p.href))}">${esc(p.title)}</a></li>`).join('') + '</ul>' : '',
        '</details>',
      ]);
    }),
    '</div>',
    '</section>',
  ]);
  const toc = [
    { id: 'document-review-example', text: 'Document review example', level: 2 },
    { id: 'how-to-use-the-kit', text: 'How to use the kit', level: 2 },
    { id: 'how-it-fits-together', text: 'How it fits together', level: 2 },
    { id: 'sections', text: 'Sections', level: 2 },
    { id: 'documentation', text: 'Documentation', level: 2 },
  ];
  return { body, toc };
}
