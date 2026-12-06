import { html, nothing, render } from 'lit';
import { ArtifactPreviewEntry } from '../../../packages/core/dist/components/artifact-preview/artifact-preview.js';
import {
  RenderedPageViewer, RenderedPageViewerEntry, type RenderedPage,
  type RenderedPageView, type RenderedPageUpdateStatus,
} from '../../../packages/core/dist/components/rendered-page-viewer/rendered-page-viewer.js';
import { shiftReportPages } from '../../../examples/mcp-workspace/render-review-views.mjs';
import { downloadArtifact } from './artifact-download.ts';

const context = { artifactId: 'west-dock-render', baseVersion: 'render-1', selectionId: 'pages' };
const pages: readonly RenderedPage[] = shiftReportPages.map(item => ({ ...item, imageUrl: './' + item.id + '.png' }));

function downloadSource() {
  const text = pages.map(item => item.label + '\n' + item.description).join('\n\n');
  downloadArtifact('west-dock-shift-report.txt', 'text/plain;charset=utf-8', text);
}

export function mountRendering(root: HTMLElement) {
  let page = 1;
  let view: RenderedPageView = 'overview';
  let update: RenderedPageUpdateStatus = 'accepted';
  let mode: 'pages' | 'text' = 'pages';
  let zoom = 'fit';

  function showMode(next: typeof mode) {
    mode = next;
    paint();
    root.querySelector<HTMLElement>('#workbench-render-title')?.focus();
  }

  function choosePage(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const result = RenderedPageViewerEntry.events.PageRequested.detail.safeParse(event.detail);
    if (!result.success || result.data.acceptedRevision !== context.baseVersion
      || pages[result.data.page - 1]?.id !== result.data.id) return;
    page = result.data.page;
    view = 'inspect';
    paint();
    void focusViewer('inspect');
  }

  function overview(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const result = RenderedPageViewerEntry.events.ViewRequested.detail.safeParse(event.detail);
    if (!result.success || result.data.acceptedRevision !== context.baseVersion) return;
    view = 'overview';
    paint();
    void focusViewer('thumbnail', page - 1);
  }

  async function focusViewer(part: 'thumbnail' | 'inspect', index = 0) {
    const viewer = root.querySelector('aui-rendered-page-viewer');
    if (!(viewer instanceof RenderedPageViewer)) return;
    await viewer.updateComplete;
    viewer.shadowRoot?.querySelectorAll<HTMLElement>('[part="' + part + '"]')[index]?.focus();
  }

  function exportSource(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const result = ArtifactPreviewEntry.events.DownloadRequested.detail.safeParse(event.detail);
    if (result.success && result.data.artifactContext?.artifactId === context.artifactId
      && result.data.artifactContext.baseVersion === context.baseVersion) downloadSource();
  }

  function setZoom(event: Event) {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    zoom = event.currentTarget.value;
    paint();
  }

  function viewer() {
    return html`
      <label class="artifact-zoom">Page zoom
        <select @change=${setZoom}>
          <option value="fit" .selected=${zoom === 'fit'}>Fit width</option>
          <option value="125" .selected=${zoom === '125'}>125%</option>
          <option value="150" .selected=${zoom === '150'}>150%</option>
        </select>
      </label>
      <div class="artifact-render-frame" role="region" aria-label="Scrollable page preview" tabindex="0">
        <aui-rendered-page-viewer data-zoom=${zoom} .pages=${pages} .page=${page} .view=${view}
          .acceptedRevision=${context.baseVersion} .updateStatus=${update}
          @aui-rendered-page-requested=${choosePage} @aui-rendered-page-view-requested=${overview}></aui-rendered-page-viewer>
      </div>
      ${update === 'failed' ? html`<p role="status">The refresh failed. Revision render-1 remains available.</p>` : nothing}
      <button type="button" @click=${() => { update = update === 'failed' ? 'accepted' : 'failed'; paint(); }}>
        ${update === 'failed' ? 'Restore preview' : 'Simulate a failed refresh'}
      </button>`;
  }

  function paint() {
    render(html`
      <aui-artifact-preview .artifactContext=${context} title="West Dock shift report" artifact-type="Text report"
        description="Read the source or inspect the rendered pages for revision render-1." downloadable
        @aui-artifact-download-requested=${exportSource}
        @aui-artifact-open-requested=${() => showMode('text')}></aui-artifact-preview>
      <section aria-labelledby="workbench-render-title" class="artifact-builder">
        <h2 id="workbench-render-title" tabindex="-1">${mode === 'pages' ? 'Rendered pages' : 'Flowing text'}</h2>
        <div class="workday-actions">
          <button type="button" aria-pressed=${String(mode === 'pages')} @click=${() => showMode('pages')}>Pages</button>
          <button type="button" aria-pressed=${String(mode === 'text')} @click=${() => showMode('text')}>Read source text</button>
        </div>
        ${mode === 'pages' ? viewer() : html`<div class="artifact-source">
          ${pages.map(item => html`<article><h3>${item.label}</h3><p>${item.description}</p></article>`)}
        </div>`}
      </section>`, root);
  }
  paint();
}
