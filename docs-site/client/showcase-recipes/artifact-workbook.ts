import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/data-grid/data-grid.js';
import '../../../packages/core/dist/components/diff-view/diff-view.js';
import '../../../packages/core/dist/components/tabs/tabs.js';
import { WorkbookBuilderEntry, type WorkbookDesign } from '../../../packages/core/dist/components/workbook-builder/workbook-builder.js';
import { validWorkbook } from '../../../packages/core/dist/components/workbook-builder/workbook-model.js';
import { eventText } from './workspace-browser.ts';
import {
  acceptWorkingEdit, discardWorkingEdit, hasWorkingConflict, openWorkingCopy, proposeWorkingEdit,
  receiveWorkingRevision, selectWorkingRange, workingContext, type ArtifactProposal,
} from './artifact-working-copy.ts';
import { cellKey, cellLabel, remainingFormula, sampleWorkbook, workbookCell, type Cell } from './artifact-workbook-fixture.ts';
import { downloadArtifact } from './artifact-download.ts';

type WorkbookContent = Readonly<{ workbook: WorkbookDesign; formulaByCell: Readonly<Record<string, string>> }>;
type Sheet = WorkbookDesign['sheets'][number];

const initialCell: Cell = { sheet: 0, row: 0, column: 3 };
const props = (sheet: Sheet) => ({
  columns: sheet.table.columns.map((label, i) => ({ key: String(i), label, sortable: false })),
  rows: sheet.table.rows.map(row => Object.fromEntries(row.map((value, i) => [String(i), value]))),
});

function workbookSummary(content: WorkbookContent): string {
  return [content.workbook.title, ...content.workbook.sheets.flatMap(sheet => [
    sheet.name, sheet.table.columns.join(' | '), ...sheet.table.rows.map(row => row.join(' | ')),
  ])].join('\n');
}

export function mountWorkbook(root: HTMLElement) {
  let cell = initialCell;
  let copy = openWorkingCopy<WorkbookContent>('harbor-workbook', cellKey(cell), { workbook: sampleWorkbook, formulaByCell: {} });
  let status = '';
  const focus = (id: string) => root.querySelector<HTMLElement>('#' + id)?.focus();

  function selectCell(next: Cell) {
    const sheet = copy.accepted.content.workbook.sheets[next.sheet];
    if (!sheet?.table.rows[next.row] || !sheet.table.columns[next.column]) return;
    cell = next;
    copy = selectWorkingRange(copy, cellKey(next));
    paint();
  }

  function setAxis(event: Event, axis: 'column' | 'row') {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    selectCell({ ...cell, [axis]: Number(event.currentTarget.value) });
  }

  function setSheet(event: Event) {
    selectCell({ ...initialCell, sheet: Number(eventText(event, 'id')) });
  }

  function proposeFormula() {
    const content = copy.accepted.content;
    const next = remainingFormula(content.workbook, cell);
    if (!next) return;
    copy = proposeWorkingEdit(copy, workingContext(copy), {
      workbook: next.workbook,
      formulaByCell: { ...content.formulaByCell, [cellKey(cell)]: next.label },
    });
    status = copy.pending ? 'Review the proposed formula before applying it.' : 'The accepted cell already shows this result.';
    paint();
    if (copy.pending) focus('workbook-review');
  }

  function proposeWorkbook(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const parsed = WorkbookBuilderEntry.events.ChangeRequested.detail.safeParse(event.detail);
    if (!parsed.success || !parsed.data.artifactContext) return;
    const workbook = validWorkbook(parsed.data.workbook);
    if (!workbook) return;
    const next = proposeWorkingEdit(copy, parsed.data.artifactContext, { workbook, formulaByCell: {} });
    if (next === copy) return;
    copy = next;
    status = 'Workbook edit ready for review.';
    paint();
  }

  function apply(proposal: ArtifactProposal<WorkbookContent>) {
    const next = acceptWorkingEdit(copy, proposal);
    if (next === copy) return;
    copy = next;
    status = 'Applied to ' + workingContext(copy).baseVersion + '.';
    paint();
    focus('workbook-status');
  }

  function discard() {
    copy = discardWorkingEdit(copy);
    status = 'Discarded the proposal. The accepted workbook is still open.';
    paint();
    focus('workbook-status');
  }

  function receiveRevision() {
    const next = structuredClone(copy.accepted.content.workbook);
    next.subtitle = 'Shift capacity and receipts · refreshed source';
    copy = receiveWorkingRevision(copy, { ...copy.accepted.content, workbook: next });
    status = 'The source advanced to ' + workingContext(copy).baseVersion + '.';
    paint();
    focus('workbook-status');
  }

  function comparison(proposal: ArtifactProposal<WorkbookContent>) {
    const stale = hasWorkingConflict(copy);
    const target = proposal.context.selectionId;
    const formula = target ? proposal.after.formulaByCell[target] : undefined;
    const position = target?.split('-').map(Number);
    const proposedCell = position?.length === 3
      ? { sheet: position[0] ?? 0, row: position[1] ?? 0, column: position[2] ?? 0 }
      : cell;
    return html`<section aria-labelledby="workbook-review" class="artifact-review">
      <h2 id="workbook-review" tabindex="-1">Review workbook change</h2>
      <p>${cellLabel(proposal.before.workbook, proposedCell)} · ${proposal.context.baseVersion}</p>
      ${formula ? html`<p>Proposed formula <code>${formula}</code> · result ${workbookCell(proposal.after.workbook, proposedCell)}</p>` : nothing}
      <aui-diff
        .beforeText=${workbookSummary(proposal.before)}
        .afterText=${workbookSummary(proposal.after)}
        before-label="Accepted workbook" after-label="Proposed draft"></aui-diff>
      ${stale ? html`<p>The source revision changed. Discard this proposal and review a new edit against the current workbook.</p>` : nothing}
      <div class="workday-actions">
        <button type="button" class="primary" ?disabled=${stale} @click=${() => apply(proposal)}>Apply workbook edit</button>
        <button type="button" @click=${discard}>Discard proposal</button>
        ${stale ? nothing : html`<button type="button" @click=${receiveRevision}>Simulate a new source revision</button>`}
      </div>
    </section>`;
  }

  function gridPanel(book: WorkbookDesign, sheet: Sheet) {
    const grid = props(sheet);
    const formula = copy.accepted.content.formulaByCell[cellKey(cell)];
    return html`<section aria-labelledby="workbook-data-title">
      <h2 id="workbook-data-title">Accepted sheet</h2>
      <aui-tabs .tabs=${book.sheets.map((entry, id) => ({ label: entry.name, id: String(id) }))}
        .current=${String(cell.sheet)} @aui-tab-selected=${setSheet}></aui-tabs>
      <aui-data-grid .label=${sheet.name + ' sample data'} .columns=${grid.columns} .rows=${grid.rows}></aui-data-grid>
      <div class="artifact-range-controls">
        <label>Row
          <select @change=${(event: Event) => setAxis(event, 'row')}>
            ${sheet.table.rows.map((row, index) => html`<option value=${index} .selected=${index === cell.row}>${index + 2} · ${row[0]}</option>`)}
          </select>
        </label>
        <label>Column
          <select @change=${(event: Event) => setAxis(event, 'column')}>
            ${sheet.table.columns.map((name, index) => html`<option value=${index} .selected=${index === cell.column}>${String.fromCharCode(65 + index)} · ${name}</option>`)}
          </select>
        </label>
      </div>
      <p>Selected ${cellLabel(book, cell)} · accepted value ${workbookCell(book, cell)}${formula ? html` · formula <code>${formula}</code>` : nothing}</p>
      <button type="button" ?disabled=${cell.column !== 3 || Boolean(copy.pending)} @click=${proposeFormula}>Review remaining formula</button>
    </section>`;
  }

  function paint() {
    const { workbook } = copy.accepted.content;
    const sheet = workbook.sheets[cell.sheet];
    if (!sheet) return;
    render(html`
      <p>Accepted revision <strong>${workingContext(copy).baseVersion}</strong></p>
      <p id="workbook-status" role="status" tabindex="-1">${status}</p>
      ${gridPanel(workbook, sheet)}
      ${copy.pending ? comparison(copy.pending) : nothing}
      <section class="artifact-builder" aria-labelledby="workbook-editor-title">
        <h2 id="workbook-editor-title">Workbook builder</h2>
        <aui-workbook-builder .workbook=${workbook} .artifactContext=${workingContext(copy)} .disabled=${Boolean(copy.pending)}
          @aui-workbook-builder-change-requested=${proposeWorkbook}></aui-workbook-builder>
        <button type="button" @click=${() => downloadArtifact(
          'harbor-workbook-draft.json', 'application/json', JSON.stringify({
            revision: workingContext(copy).baseVersion, ...copy.accepted.content,
          }, null, 2),
        )}>Download accepted workbook data</button>
      </section>
    `, root);
  }

  paint();
}
