import { html, nothing, render } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { exhibits, exhibitFormats } from '../../../examples/mcp-workspace/exhibit-views.mjs';
import '../../../packages/core/dist/components/artifact-preview/artifact-preview.js';
import '../../../packages/core/dist/components/filter-bar/filter-bar.js';
import '../../../packages/core/dist/components/record-list/record-list.js';
import { createExhibitGallery } from './exhibit-gallery.ts';
import { eventText } from './workspace-browser.ts';

type Exhibit = (typeof exhibits)[number];
const formats = new Map<string, string>(exhibitFormats.map(format => [format.id, format.label]));
const options = [
  { id: 'all', label: 'All', count: exhibits.length },
  ...exhibitFormats.map(format => ({
    ...format,
    count: exhibits.filter(item => item.format === format.id).length,
  })),
];
const root = document.getElementById('exhibits');
if (root) mount(root);

function mount(root: HTMLElement) {
  let filter = 'all';
  let selected = exhibits[0]!;
  let playbackFallback: 'video' | 'gallery' | undefined;
  let notice = '';
  let pending: AbortController | undefined;
  const gallery = createExhibitGallery(paint);

  function matching() {
    return exhibits.filter(item => filter === 'all' || item.format === filter);
  }

  function select(item: Exhibit) {
    selected = item;
    playbackFallback = undefined;
    notice = '';
    pending?.abort();
    pending = undefined;
    paint();
  }

  function selectRecord(event: Event) {
    const item = matching().find(item => item.id === eventText(event, 'id'));
    if (!item) return;
    select(item);
    root.querySelector<HTMLElement>('#exhibit-title')?.focus();
  }

  function filterRecords(event: Event) {
    const id = eventText(event, 'id');
    if (!options.some(option => option.id === id)) return;
    filter = id;
    const results = matching();
    if (!results.includes(selected) && results[0]) select(results[0]);
    else paint();
  }

  function showFallback(message: string, format: 'video' | 'gallery') {
    notice = message;
    playbackFallback = format;
    paint();
    root.querySelector<HTMLElement>('#exhibit-sample')?.focus();
  }

  async function openLive(item: Exhibit) {
    if (!item.href || pending) return;
    const request = new AbortController();
    pending = request;
    notice = 'Checking the live demo…';
    paint();
    const available = await fetch(item.href, { method: 'HEAD', signal: AbortSignal.any([request.signal, AbortSignal.timeout(5000)]) })
      .then(response => response.ok, () => false);
    if (pending !== request) return;
    pending = undefined;
    if (available) {
      location.assign(item.href);
      return;
    }
    showFallback('The live demo could not open. Watch the captioned recording below.', 'video');
  }

  function walkthrough(item: Exhibit) {
    return html`<video controls playsinline preload="metadata" aria-label=${item.title}
        poster=${'./media/' + item.clip + '.png'} src=${'./media/' + item.clip + '.mp4'}
        @error=${() => { if (selected === item) showFallback('The recording could not load. The original stills are available below.', 'gallery'); }}>
        <track kind="captions" srclang="en" label="English" src=${'./media/' + item.clip + '.vtt'} default>
      </video>`;
  }

  function sample(item: Exhibit) {
    if (item.format === 'gallery' || playbackFallback === 'gallery') return gallery();
    if (item.format === 'video') return walkthrough(item);
    if (item.format !== 'live') return html`<a href=${item.href}>Open ${formats.get(item.format)?.toLowerCase()}</a>`;
    if (!playbackFallback) return html`<button class="primary" ?disabled=${Boolean(pending)}
      @click=${() => void openLive(item)}>Open live demo</button>`;
    return walkthrough(item);
  }

  function openSample() {
    const details = root.querySelector<HTMLDetailsElement>('#exhibit-sample');
    if (!details) return;
    details.open = true;
    details.querySelector('summary')?.focus();
  }

  function paint() {
    const records = matching().map(item => ({ id: item.id, title: item.title, kind: formats.get(item.format) }));
    const item = selected;
    render(html`
      <aui-filter-bar label="Exhibit format" .options=${options} .selected=${filter}
        @aui-filter-selected=${filterRecords}></aui-filter-bar>
      <div class="exhibit-browser">
        <aui-record-list label="Exhibits" selectable .records=${records} @aui-record-list-activated=${selectRecord}></aui-record-list>
        ${keyed(item.id, html`<section class="exhibit-detail" id="exhibit-title" tabindex="-1" aria-label=${item.title}>
          <aui-artifact-preview title=${item.title} artifact-type=${formats.get(item.format)} description=${item.description}
            @aui-artifact-open-requested=${openSample}>
          </aui-artifact-preview>
          <details id="exhibit-sample" tabindex="-1" ?open=${Boolean(playbackFallback)}>
            <summary>${formats.get(item.format)} · ${item.format === 'gallery' ? '2 stills' : item.title}</summary>
            <div class="exhibit-preview">${sample(item)}</div>
          </details>
          ${notice ? html`<p role="status" class="muted">${notice}</p>` : nothing}
        </section>`)}
      </div>`, root);
  }

  paint();
}
