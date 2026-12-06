import { html } from 'lit';
import {
  RenderedPageViewer, RenderedPageViewerEntry, type RenderedPage,
} from '../../../packages/core/dist/components/rendered-page-viewer/rendered-page-viewer.js';
import { exhibitStills } from '../../../examples/mcp-workspace/exhibit-views.mjs';
import { createExhibitReviewPanel } from './exhibit-review-panel.ts';

const stills: readonly RenderedPage[] = exhibitStills;
const revision = 'exhibit-stills-1';

export function createExhibitGallery(paint: () => void) {
  let page = 1;
  let view: 'overview' | 'inspect' = 'overview';
  const review = createExhibitReviewPanel(paint);

  async function focus(event: Event, part: 'inspect' | 'thumbnail', index = 0) {
    if (!(event.currentTarget instanceof RenderedPageViewer)) return;
    const viewer = event.currentTarget;
    await viewer.updateComplete;
    viewer.shadowRoot?.querySelectorAll<HTMLElement>('[part="' + part + '"]')[index]?.focus();
  }

  function select(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const result = RenderedPageViewerEntry.events.PageRequested.detail.safeParse(event.detail);
    if (!result.success || result.data.acceptedRevision !== revision || stills[result.data.page - 1]?.id !== result.data.id) return;
    page = result.data.page;
    view = 'inspect';
    paint();
    void focus(event, 'inspect');
  }

  function overview(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const result = RenderedPageViewerEntry.events.ViewRequested.detail.safeParse(event.detail);
    if (!result.success || result.data.acceptedRevision !== revision) return;
    view = 'overview';
    paint();
    void focus(event, 'thumbnail', page - 1);
  }

  return () => html`
    <aui-rendered-page-viewer .pages=${stills} .page=${page} .view=${view}
      .acceptedRevision=${revision} update-status="accepted"
      @aui-rendered-page-requested=${select} @aui-rendered-page-view-requested=${overview}>
    </aui-rendered-page-viewer>
    ${view === 'inspect' ? html`<a href=${stills[page - 1]?.imageUrl}
      target="_blank" rel="noopener">Open ${stills[page - 1]?.label} at full size (opens in a new tab)</a>
      ${review(stills[page - 1]!.id)}` : ''}
  `;
}
