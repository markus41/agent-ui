import { html, nothing, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import '../../../packages/core/dist/components/card/card.js';
import '../../../packages/core/dist/components/output-tray/output-tray.js';
import '../../../packages/core/dist/components/source-chips/source-chips.js';
import { exhibitEvidence } from '../../../examples/mcp-workspace/exhibit-evidence.mjs';
import { downloadArtifact } from './artifact-download.ts';
import { createExhibitAttachment, exhibitReference, type ExhibitAttachment, type ExhibitSource } from './exhibit-attachment.ts';
import { copyText, eventText } from './workspace-browser.ts';

type Reference = 'history' | 'source' | 'attachment';
type PreparedAttachment = ExhibitAttachment & { note: string };

export function createExhibitReviewPanel(paint: () => void): (id: string) => TemplateResult | typeof nothing {
  const drafts = new Map<string, string>();
  const notes = new Map<string, string>();
  const files = new Map<string, PreparedAttachment>();
  const pending = new Set<string>();
  const feedback = new Map<string, string>();

  function referenceId(source: ExhibitSource, target: Reference) {
    return 'exhibit-' + target + '-' + source.id;
  }

  function reveal(source: ExhibitSource, target: Reference, event?: Event) {
    event?.preventDefault();
    const details = document.getElementById(referenceId(source, target));
    if (!(details instanceof HTMLDetailsElement)) return;
    details.open = true;
    details.querySelector('summary')?.focus();
  }

  function writeDraft(source: ExhibitSource, event: Event) {
    if (!(event.currentTarget instanceof HTMLTextAreaElement)) return;
    drafts.set(source.id, event.currentTarget.value);
  }

  function save(source: ExhibitSource, event: Event) {
    event.preventDefault();
    const note = drafts.get(source.id)?.trim();
    if (!note || note.length > 4000) return;
    notes.set(source.id, note);
    feedback.set(source.id, 'Note pinned to ' + source.still.label + ' for this page.');
    paint();
  }

  async function prepare(source: ExhibitSource) {
    const { id } = source;
    if (pending.has(id)) return;
    const note = notes.get(id) ?? '';
    pending.add(id);
    feedback.set(id, 'Preparing the offline review attachment…');
    paint();
    try {
      const file = await createExhibitAttachment(source, note, AbortSignal.timeout(5000));
      files.set(id, { ...file, note });
      feedback.set(id, 'Attachment ready. Download it from Review files.');
    } catch {
      feedback.set(id, 'The original image could not be verified. Retry to prepare a new attachment.');
    } finally {
      pending.delete(id);
      paint();
    }
  }

  function exportFile(source: ExhibitSource, event: Event) {
    const file = files.get(source.id);
    if (file?.name !== eventText(event, 'key')) return;
    downloadArtifact(file.name, 'text/html;charset=utf-8', file.body);
    feedback.set(source.id, 'Downloaded ' + file.name + '.');
    paint();
  }

  function noteForm(source: ExhibitSource, note: string) {
    const field = 'review-note-' + source.id;
    return html`<form @submit=${(event: Event) => save(source, event)} class="exhibit-note">
      <label for=${field}>Review note</label>
      <textarea id=${field} rows="3" maxlength="4000" required .value=${drafts.get(source.id) ?? note}
        @input=${(event: Event) => writeDraft(source, event)}></textarea>
      <button type="submit">Pin note</button>
    </form>
    ${note ? html`<div class="exhibit-pinned-note"><strong>Pinned note</strong><p>${note}</p></div>` : nothing}`;
  }

  function history(source: ExhibitSource) {
    return html`<details id=${referenceId(source, 'history')}>
      <summary>History</summary>
      <p><time datetime=${source.date}>${source.date}</time> · The original still entered the Kit with the demo fallback showcase.</p>
      <p>${source.record} · <a href=${source.workflow} target="_blank" rel="noopener">Open the live workflow in a new tab</a></p>
    </details>`;
  }

  function provenance(source: ExhibitSource) {
    const text = exhibitReference(source);
    return html`<details id=${referenceId(source, 'source')}>
      <summary>Source revision</summary>
      <aui-clipboard label="Copy source reference" .value=${text}
        @aui-clipboard-copy-requested=${(event: Event) => copyText(event, text, document.getElementById('exhibit-copy-' + source.id), 'Source reference')}>
      </aui-clipboard>
      <p role="status" id=${'exhibit-copy-' + source.id}></p>
    </details>`;
  }

  function attachments(source: ExhibitSource, note: string) {
    const file = files.get(source.id);
    const items = file ? [{
      key: file.name, title: file.name, artifactType: 'Offline HTML',
      note: file.note !== note ? 'Contains the note from when this file was prepared.' : 'Original image and exact source reference.',
    }] : [];
    return html`<details id=${referenceId(source, 'attachment')}>
      <summary>Review attachment</summary>
      <p>The offline HTML includes this image, its source reference, and the pinned note.</p>
      <button type="button" ?disabled=${pending.has(source.id)}
        @click=${() => void prepare(source)}>${file ? 'Prepare updated attachment' : 'Prepare attachment'}</button>
      ${file ? html`<aui-output-tray label="Review files" .items=${items}
        @aui-output-item-open-requested=${(event: Event) => exportFile(source, event)}></aui-output-tray>` : nothing}
    </details>`;
  }

  function links(source: ExhibitSource) {
    return html`<nav aria-label="Exhibit references">
      <a href=${'#' + referenceId(source, 'history')} @click=${(event: Event) => reveal(source, 'history', event)}>History</a>
      <a href=${'#' + referenceId(source, 'source')} @click=${(event: Event) => reveal(source, 'source', event)}>Source revision</a>
      <a href=${'#' + referenceId(source, 'attachment')} @click=${(event: Event) => reveal(source, 'attachment', event)}>Attachment</a>
    </nav>`;
  }

  return (id: string) => {
    const source = exhibitEvidence.find(item => item.id === id);
    if (!source?.still) return nothing;
    const note = notes.get(id) ?? '';
    return html`${keyed(id, html`<aui-card heading=${'Review ' + source.still.label} class="exhibit-review-panel">
      ${noteForm(source, note)}
      <aui-source-chips label="Pinned source" .sources=${[{ id, label: source.record, kind: 'file', url: source.still.imageUrl }]}
        @aui-source-activated=${(event: Event) => { if (eventText(event, 'id') === id) reveal(source, 'source'); }}></aui-source-chips>
      ${links(source)}
      ${history(source)}
      ${provenance(source)}
      ${attachments(source, note)}
      <p role="status" class="muted">${feedback.get(id) ?? ''}</p>
    </aui-card>`)}`;
  };
}
