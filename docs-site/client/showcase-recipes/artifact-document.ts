import { html, nothing, render } from 'lit';
import { live } from 'lit/directives/live.js';
import '../../../packages/core/dist/components/diff-view/diff-view.js';
import { DocumentBuilderEntry, type DocumentDraft } from '../../../packages/core/dist/components/document-builder/document-builder.js';
import { validDocument } from '../../../packages/core/dist/components/document-builder/document-model.js';
import { receiptSource } from '../../../examples/mcp-workspace/artifact-views.mjs';
import { downloadArtifact } from './artifact-download.ts';
import {
  acceptWorkingEdit, discardWorkingEdit, hasWorkingConflict, openWorkingCopy, proposeWorkingEdit,
  receiveWorkingRevision, selectWorkingRange, workingContext, type ArtifactProposal,
} from './artifact-working-copy.ts';

const specimen = DocumentBuilderEntry.props.parse({
  state: 'ready',
  document: {
    format: 'document',
    design: { title: 'West Dock shift report', subtitle: 'Inspection, receipts, and handoff',
      purpose: 'Shift handoff', organization: 'Harbor Operations', preparedFor: 'Dispatch coordinator' },
    sections: [
      { heading: 'Ramp inspection', lines: ['The west ramp check is awaiting a final photo.', 'Do not schedule unloading before the check is complete.'] },
      { heading: 'Receiving summary', lines: [receiptSource, 'Send unmatched receipts to the next shift.'] },
    ],
  },
}).document;

type Paragraph = { key: string; label: string; section: number; index: number };

function listParagraphs(doc: DocumentDraft): Paragraph[] {
  return doc.sections.flatMap((section, number) => section.lines.map((_, index) => ({
    key: number + ':' + index, label: section.heading + ' · paragraph ' + (index + 1), section: number, index,
  })));
}

function paragraphAt(doc: DocumentDraft, paragraph: Paragraph) {
  return doc.sections[paragraph.section]?.lines[paragraph.index] ?? '';
}

function documentText(doc: DocumentDraft) {
  return [
    doc.design.title,
    doc.design.subtitle ?? '',
    doc.design.purpose ?? '',
    ...doc.sections.flatMap(section => [section.heading, ...section.lines, '']),
  ].join('\n');
}

export function mountDocument(root: HTMLElement) {
  const first = listParagraphs(specimen)[0];
  if (!first) return;

  let selection = first;
  let copy = openWorkingCopy('west-dock-report', first.key, specimen);
  let status = '';
  const focus = (id: string) => root.querySelector<HTMLElement>('#' + id)?.focus();

  function select(event: Event) {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    const key = event.currentTarget.value;
    const paragraph = listParagraphs(copy.accepted.content).find(item => item.key === key);
    if (!paragraph) return;
    selection = paragraph;
    copy = selectWorkingRange(copy, key);
    paint();
  }

  function proposeText(event: SubmitEvent) {
    event.preventDefault();
    if (!(event.currentTarget instanceof HTMLFormElement) || copy.pending) return;
    const value = new FormData(event.currentTarget).get('paragraph');
    if (typeof value !== 'string' || value.length > 512 || !value.trim()) return;
    const next = structuredClone(copy.accepted.content);
    const lines = next.sections[selection.section]?.lines;
    if (!lines) return;
    lines[selection.index] = value.trim();
    const validated = validDocument(next);
    if (!validated) {
      status = 'This wording includes an unsupported character.';
      paint();
      return;
    }
    copy = proposeWorkingEdit(copy, workingContext(copy), validated);
    status = copy.pending ? 'Paragraph edit ready for review.' : 'The proposed wording matches the accepted paragraph.';
    paint();
    if (copy.pending) focus('document-comparison');
  }

  function proposeDocument(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const parsed = DocumentBuilderEntry.events.ChangeRequested.detail.safeParse(event.detail);
    if (!parsed.success || !parsed.data.artifactContext) return;
    const validated = validDocument(parsed.data.document);
    if (!validated) return;
    const next = proposeWorkingEdit(copy, parsed.data.artifactContext, validated);
    if (next === copy) return;
    copy = next;
    status = 'Document builder edit ready for review.';
    paint();
  }

  function changeSource() {
    const updated = structuredClone(copy.accepted.content);
    updated.design.subtitle = 'Inspection, receipts, and handoff · refreshed source';
    copy = receiveWorkingRevision(copy, updated);
    status = 'The source advanced to ' + workingContext(copy).baseVersion + '.';
    paint();
    focus('document-status');
  }

  function apply(proposal: ArtifactProposal<DocumentDraft>) {
    const next = acceptWorkingEdit(copy, proposal);
    if (next === copy) return;
    copy = next;
    status = 'Applied to ' + workingContext(copy).baseVersion + '.';
    paint();
    focus('document-status');
  }

  function discard() {
    status = 'Discarded the proposal. The accepted document is still open.';
    copy = discardWorkingEdit(copy);
    paint();
    focus('document-status');
  }

  function comparison(proposal: ArtifactProposal<DocumentDraft>) {
    const stale = hasWorkingConflict(copy);
    const anchor = listParagraphs(proposal.before).find(item => item.key === proposal.context.selectionId);
    return html`<section class="artifact-review" aria-labelledby="document-comparison">
      <h2 id="document-comparison" tabindex="-1">Review document change</h2>
      <p>${anchor?.label ?? 'Document design'} · ${proposal.context.baseVersion}</p>
      <aui-diff
        .beforeText=${documentText(proposal.before)} .afterText=${documentText(proposal.after)}
        before-label="Accepted document" after-label="Proposed draft"></aui-diff>
      ${stale ? html`<p>The accepted revision changed. Review a new proposal against the current document.</p>` : nothing}
      <div class="workday-actions">
        <button class="primary" type="button" ?disabled=${stale} @click=${() => apply(proposal)}>Apply document edit</button>
        <button type="button" @click=${discard}>Discard proposal</button>
        ${stale ? nothing : html`<button type="button" @click=${changeSource}>Simulate a new source revision</button>`}
      </div>
    </section>`;
  }

  function editor() {
    return html`<section class="artifact-builder" aria-labelledby="document-edit-title">
      <h2 id="document-edit-title">Edit a paragraph</h2>
      <form @submit=${proposeText}>
        <label>Paragraph
          <select @change=${select}>
            ${listParagraphs(copy.accepted.content).map(item => html`<option value=${item.key} .selected=${item.key === selection.key}>${item.label}</option>`)}
          </select>
        </label>
        <label>Proposed wording
          <textarea name="paragraph" rows="3" required maxlength="512" .value=${live(paragraphAt(copy.accepted.content, selection))}
            ?disabled=${Boolean(copy.pending)}></textarea>
        </label>
        <button type="submit" ?disabled=${Boolean(copy.pending)}>Review paragraph edit</button>
      </form>
    </section>`;
  }

  function paint() {
    render(html`
      <p>Accepted revision <strong>${workingContext(copy).baseVersion}</strong></p>
      <p id="document-status" role="status" tabindex="-1">${status}</p>
      ${editor()}
      ${copy.pending ? comparison(copy.pending) : nothing}
      <section class="artifact-builder" aria-labelledby="document-preview-title">
        <h2 id="document-preview-title">Document builder</h2>
        <aui-document-builder .document=${copy.accepted.content} .artifactContext=${workingContext(copy)} .disabled=${Boolean(copy.pending)}
          @aui-document-builder-change-requested=${proposeDocument}></aui-document-builder>
        <button type="button" @click=${() => downloadArtifact(
          'west-dock-shift-report-draft.txt', 'text/plain;charset=utf-8', documentText(copy.accepted.content),
        )}>Download accepted document text</button>
      </section>`, root);
  }

  paint();
}
