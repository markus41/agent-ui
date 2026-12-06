/**
 * The inline script that draws every `pre.mermaid` on a page.
 *
 * It lived inside `layout.mts` until audit rows D-P1#5 and D-P2 measured what
 * it cost. Two things were wrong with the old shape, and both are fixed here:
 *
 * 1. It imported Mermaid the moment the page parsed. A live trace of `/` and
 *    `/program/index.html` showed 28 `.mjs` files -- `mermaid.esm.min.mjs`
 *    plus 27 chunks, ~237 KB brotli / ~801 KB decoded -- fetched to draw one
 *    flowchart, whether or not the reader ever scrolled to it, and 2 long
 *    tasks (71 ms + 70 ms) spent initialising it. The import is now behind an
 *    `IntersectionObserver`: it starts when a diagram comes within a screen
 *    of the viewport, and a reader who never reaches one pays nothing. That
 *    is what makes `program/build.mjs`'s "the network cost stays per diagram,
 *    not per site" true of the network, and not only of Mermaid's own chunk
 *    graph.
 * 2. It let the SVG resize the page under the reader. `<pre class="mermaid">`
 *    is a block of source text until Mermaid replaces it, and on `/` that
 *    block measured 605 px against the 746 px the drawn diagram wanted: a
 *    141 px jump, on a 900 px viewport, in the element that was also the LCP
 *    element -- the 0.148 CLS the audit recorded. So each figure is measured
 *    BEFORE anything replaces it and its own placeholder height is published
 *    as `--doc-diagram-reserve`; `styles/docs.css` holds the box at that size
 *    and fits the drawn SVG inside it. The reservation is per diagram and
 *    comes from that diagram's own source, because the source is the only
 *    dimension available before the renderer has run.
 *
 *    The source is a good predictor and not a perfect one, so the fit is
 *    BOUNDED. Measured across every diagram on the site, the landing page's
 *    flow draws 720 px into a 579 px box (1.24x, invisible once scaled) but
 *    the program timeline draws 829 px into 282 px (2.9x, which would be a
 *    thumbnail) and the program overview's second figure draws 87 px into
 *    467 px (0.19x, which would be a diagram marooned in whitespace).
 *    `settle()` therefore keeps the reservation only inside [0.8, 1.35] and
 *    otherwise releases the box to the diagram's own height, taking the shift
 *    rather than the distortion. It measures and decides synchronously, in
 *    the same layout, so a released box is never a visible jump. The pages
 *    that fall outside the band shifted before this change too and are no
 *    worse; the page the audit measured over the threshold is inside it.
 *
 * Everything else is unchanged and load-bearing:
 *
 * - The diagram is themed from the RESOLVED `--aui-*` tokens, read off a
 *   probe element rather than guessed, and redrawn on `aui-theme-change`
 *   so it follows light, dark and true dark like the rest of the page.
 * - It is a classic script with a dynamic `import()`. These pages open off
 *   `file://` as readily as off a server, and there the import fails; the
 *   figure falls to `data-diagram="source"` and the diagram source stays
 *   readable as text.
 * - Each figure ends at `data-diagram="rendered"`, `"failed"` or `"source"`,
 *   which is the contract `docs-site/site.test.mts` and the diagram smoke
 *   test assert on.
 */

/**
 * @param {string} siteRoot Relative prefix from the page to the site root.
 * @returns {string} The `<script>` element to place at the end of `<body>`.
 */
export function diagramLoader(siteRoot) {
  return `<script>
(function () {
  var nodes = Array.prototype.slice.call(document.querySelectorAll('pre.mermaid'));
  if (!nodes.length) return;
  var sources = nodes.map(function (n) { return n.textContent; });
  var figures = nodes.map(function (n) { return n.closest('[data-diagram]') || n; });
  var drawn = [];

  /* How far a drawn diagram may be nudged to fit the box its source already
     occupied. Inside this band the scale is not noticeable and the page does
     not move; outside it the diagram would be squashed or marooned in
     whitespace, and then the diagram wins and the box changes. */
  var FIT_MIN = 0.8;
  var FIT_MAX = 1.35;
  var reserved = [];

  /* Measured before anything replaces the source text, and published for
     styles/docs.css to hold the box at. Reading it later would read the SVG. */
  function reserve() {
    for (var i = 0; i < nodes.length; i++) {
      var height = Math.round(nodes[i].getBoundingClientRect().height);
      reserved[i] = height;
      if (height > 0) figures[i].style.setProperty('--doc-diagram-reserve', height + 'px');
    }
  }

  /* Run once the SVG is in place, synchronously, so no frame is painted
     between the measurement and the decision -- a released box is one layout,
     not a visible jump. */
  function settle(i) {
    var box = reserved[i];
    if (!box) return;
    figures[i].style.setProperty('--doc-diagram-reserve', 'auto');
    var natural = nodes[i].getBoundingClientRect().height;
    var ratio = natural / box;
    if (natural > 0 && ratio >= FIT_MIN && ratio <= FIT_MAX) {
      figures[i].style.setProperty('--doc-diagram-reserve', box + 'px');
    } else {
      figures[i].style.removeProperty('--doc-diagram-reserve');
      reserved[i] = 0;
    }
  }

  var colorContext;
  function mermaidColor(value) {
    // Mermaid's parser accepts legacy RGB. The browser resolves modern token
    // values (including wide-gamut colors) into the canvas's sRGB space.
    colorContext = colorContext || document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!colorContext) return value;
    colorContext.fillStyle = value;
    var serialized = colorContext.fillStyle;
    if (/^#[0-9a-f]{6}$/i.test(serialized) || serialized.startsWith('rgb')) return serialized;
    colorContext.clearRect(0, 0, 1, 1);
    colorContext.fillRect(0, 0, 1, 1);
    var channels = colorContext.getImageData(0, 0, 1, 1).data;
    return 'rgba(' + channels[0] + ', ' + channels[1] + ', ' + channels[2] + ', ' + channels[3] / 255 + ')';
  }

  function color(token) {
    var probe = document.createElement('span');
    probe.style.color = 'var(' + token + ')';
    probe.style.display = 'none';
    document.body.appendChild(probe);
    var value = getComputedStyle(probe).color;
    probe.remove();
    return mermaidColor(value);
  }
  function variables() {
    var root = getComputedStyle(document.documentElement);
    var dark = document.documentElement.getAttribute('data-theme') !== 'light';
    var v = {
      background: color('--aui-surface-base'),
      mainBkg: color('--aui-surface-raised'),
      primaryColor: color('--aui-surface-raised'),
      primaryTextColor: color('--aui-text'),
      primaryBorderColor: color('--aui-line-strong'),
      secondaryColor: color('--aui-surface-soft'),
      secondaryTextColor: color('--aui-text'),
      secondaryBorderColor: color('--aui-line-subtle'),
      tertiaryColor: color('--aui-surface-soft'),
      tertiaryTextColor: color('--aui-text-soft'),
      tertiaryBorderColor: color('--aui-line-subtle'),
      lineColor: color('--aui-text-muted'),
      textColor: color('--aui-text'),
      nodeBorder: color('--aui-line-strong'),
      nodeTextColor: color('--aui-text'),
      clusterBkg: color('--aui-surface-soft'),
      clusterBorder: color('--aui-line-subtle'),
      edgeLabelBackground: color('--aui-surface-base'),
      titleColor: color('--aui-text'),
      noteBkgColor: color('--aui-surface-soft'),
      noteTextColor: color('--aui-text'),
      noteBorderColor: color('--aui-line-subtle'),
      actorBkg: color('--aui-surface-raised'),
      actorBorder: color('--aui-line-strong'),
      actorTextColor: color('--aui-text'),
      signalColor: color('--aui-text'),
      signalTextColor: color('--aui-text'),
      labelBoxBkgColor: color('--aui-surface-soft'),
      labelTextColor: color('--aui-text'),
      loopTextColor: color('--aui-text'),
      activationBkgColor: color('--aui-surface-soft'),
      activationBorderColor: color('--aui-line-strong'),
      sequenceNumberColor: color('--aui-color-on-primary'),
      git0: color('--aui-color-primary'),
      git1: color('--aui-color-info'),
      git2: color('--aui-color-success'),
      git3: color('--aui-color-warning'),
      gitBranchLabel0: color('--aui-color-on-primary'),
      commitLabelColor: color('--aui-text'),
      commitLabelBackground: color('--aui-surface-soft'),
      tagLabelColor: color('--aui-text'),
      tagLabelBackground: color('--aui-surface-soft'),
      tagLabelBorder: color('--aui-line-strong'),
      fontFamily: root.getPropertyValue('--aui-font-sans').trim() || 'system-ui, sans-serif',
      fontSize: '14px'
    };
    return { dark: dark, vars: v };
  }
  function draw(mermaid, which) {
    which.forEach(function (i) { nodes[i].removeAttribute('data-processed'); nodes[i].textContent = sources[i]; });
    var t = variables();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      darkMode: t.dark,
      themeVariables: t.vars,
      fontFamily: t.vars.fontFamily,
      flowchart: { htmlLabels: true, curve: 'basis' },
      kanban: { ticketBaseUrl: '' }
    });
    return mermaid.run({ nodes: which.map(function (i) { return nodes[i]; }) }).then(function () {
      which.forEach(function (i) { settle(i); figures[i].setAttribute('data-diagram', 'rendered'); });
    }).catch(function (error) {
      which.forEach(function (i) {
        nodes[i].removeAttribute('data-processed');
        nodes[i].textContent = sources[i];
        figures[i].setAttribute('data-diagram', 'failed');
      });
      console.warn('diagram', error);
    });
  }

  /* One import for the page, started by whichever diagram is approached
     first; the module resolves once and every later diagram reuses it. */
  var pending = null;
  var themeFrame = 0;
  function renderer() {
    if (pending) return pending;
    pending = import('${siteRoot === '' ? './' : siteRoot}assets/mermaid/mermaid.esm.min.mjs').then(function (module) {
      var mermaid = module.default;
      document.addEventListener('aui-theme-change', function () {
        if (themeFrame || !drawn.length) return;
        themeFrame = requestAnimationFrame(function () {
          themeFrame = 0;
          draw(mermaid, drawn.slice());
        });
      });
      return mermaid;
    });
    return pending;
  }

  function render(i) {
    if (drawn.indexOf(i) !== -1) return;
    drawn.push(i);
    renderer().then(function (mermaid) { return draw(mermaid, [i]); }).catch(function () {
      figures[i].setAttribute('data-diagram', 'source');
    });
  }

  reserve();

  if (typeof IntersectionObserver !== 'function') {
    for (var i = 0; i < nodes.length; i++) render(i);
    return;
  }
  /* Enough margin that the diagram is drawn just before it is scrolled to
     rather than as it appears, and not so much that a page-long document
     fetches the renderer for a figure nobody reaches. */
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      render(figures.indexOf(entry.target));
    });
  }, { rootMargin: '300px 0px' });
  figures.forEach(function (figure) { observer.observe(figure); });
})();
</script>
`;
}
