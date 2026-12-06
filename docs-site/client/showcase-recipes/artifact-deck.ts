import { html, render } from 'lit';
import { initialSlides, moveSlide, toDeck, type HandoffSlide } from './artifact-deck-fixture.ts';
import { downloadArtifact } from './artifact-download.ts';

export function mountDeck(root: HTMLElement) {
  let slides = initialSlides;
  let selected = slides[0]?.id ?? '';
  let status = '';

  function open(slide: HandoffSlide) {
    selected = slide.id;
    paint();
    root.querySelector<HTMLElement>('#workbench-slide-title')?.focus();
  }

  function reorder(direction: -1 | 1) {
    const index = slides.findIndex(slide => slide.id === selected);
    const next = moveSlide(slides, index, direction);
    if (next === slides) return;
    slides = next;
    status = 'Selected slide moved to position ' + (index + direction + 1) + '.';
    paint();
    root.querySelector<HTMLElement>('#workbench-slide-status')?.focus();
  }

  function filmstrip() {
    return html`<ol class="artifact-filmstrip" aria-label="Slide order">
      ${slides.map((slide, index) => html`<li>
        <button type="button" aria-current=${slide.id === selected ? 'true' : 'false'} @click=${() => open(slide)}>
          <span>Slide ${index + 1}</span>
          <strong>${slide.heading}</strong>
          <span>${slide.lines[0]}</span>
        </button>
      </li>`)}
    </ol>`;
  }

  function downloadNotes() {
    const text = slides.map((slide, index) => [
      'Slide ' + (index + 1) + ' · ' + slide.heading,
      ...slide.lines,
      'Speaker notes: ' + slide.notes,
    ].join('\n')).join('\n\n');
    downloadArtifact('west-dock-slide-notes.txt', 'text/plain;charset=utf-8', text);
  }

  function paint() {
    const index = slides.findIndex(slide => slide.id === selected);
    const slide = slides[index];
    if (!slide) return;
    render(html`
      ${filmstrip()}
      <section class="artifact-notes" aria-labelledby="workbench-slide-title">
        <h2 id="workbench-slide-title" tabindex="-1">${slide.heading}</h2>
        <p class="muted">Slide ${index + 1} of ${slides.length}</p>
        <ul>${slide.lines.map(line => html`<li>${line}</li>`)}</ul>
        <h3>Speaker notes</h3><p>${slide.notes}</p>
        <div class="workday-actions">
          <button type="button" ?disabled=${index === 0} @click=${() => reorder(-1)}>Move slide earlier</button>
          <button type="button" ?disabled=${index + 1 === slides.length} @click=${() => reorder(1)}>Move slide later</button>
          <button type="button" @click=${downloadNotes}>Download slide notes</button>
        </div>
        <p id="workbench-slide-status" role="status" tabindex="-1">${status}</p>
      </section>
      <details class="artifact-builder"><summary>Preview the reordered presentation</summary>
        <aui-deck-builder .deck=${toDeck(slides)} disabled></aui-deck-builder>
      </details>`, root);
  }

  paint();
}
