import { html, nothing } from 'lit';
import '../../../packages/core/dist/components/output-tray/output-tray.js';
import { copyText, eventText } from './workspace-browser.ts';
import { downloadArtifact } from './artifact-download.ts';
import { exportScopeLabel, exportText, labelFor, type ExportScope, type Format } from './usage-review-model.ts';

type FileSnapshot = { name: string; body: string; format: Format; scope: string };

export function createUsageExport(root: HTMLElement, paint: () => void, focus: (id: string) => void) {
  let scope: ExportScope | undefined;
  let format: Format = 'csv';
  let file: FileSnapshot | undefined;

  function open(next: ExportScope) {
    if (!next.rows.length) return;
    scope = next;
    paint();
    focus('usage-export-title');
  }

  function close() {
    scope = undefined;
    paint();
    focus('usage-export-open');
  }

  function changeFormat(event: Event) {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    const value = event.currentTarget.value;
    if (value !== 'csv' && value !== 'txt') return;
    format = value;
    paint();
  }

  function prepare() {
    if (!scope) return;
    file = {
      name: 'usage-' + scope.filter + (scope.selected ? '-selected.' : '-visible.') + format,
      body: exportText(scope, format),
      format,
      scope: exportScopeLabel(scope),
    };
    scope = undefined;
    paint();
    focus('usage-export-file');
  }

  function download(event: Event) {
    if (!file || eventText(event, 'key') !== file.name) return;
    const type = file.format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8';
    downloadArtifact(file.name, type, file.body);
  }

  function filePanel(snapshot: FileSnapshot) {
    const items = [{ key: snapshot.name, title: snapshot.name,
      artifactType: snapshot.format === 'csv' ? 'CSV' : 'Plain text', note: snapshot.scope }];
    return html`<section class="usage-panel" aria-labelledby="usage-export-file">
      <h3 id="usage-export-file" tabindex="-1">Prepared export</h3>
      <aui-output-tray label="Exported file" .items=${items} @aui-output-item-open-requested=${download}></aui-output-tray>
      <details><summary>Read or copy export</summary>
        <aui-clipboard label="Copy export" .value=${snapshot.body}
          @aui-clipboard-copy-requested=${(event: Event) => copyText(event, snapshot.body, root.querySelector('#usage-export-copy'), 'Export')}>
        </aui-clipboard>
        <p id="usage-export-copy" role="status"></p>
      </details>
    </section>`;
  }

  function view() {
    return html`${scope ? html`<section class="usage-panel" aria-labelledby="usage-export-title">
      <h3 id="usage-export-title" tabindex="-1">Review export</h3>
      <p>${exportScopeLabel(scope)}</p>
      <ul>${scope.rows.map(row => html`<li>${labelFor(row)} · ${row.runs} runs</li>`)}</ul>
      <label class="usage-format">File format<select .value=${format} @change=${changeFormat}>
        <option value="csv">CSV</option><option value="txt">Plain text</option>
      </select></label>
      <div class="workday-actions"><button type="button" @click=${close}>Cancel</button>
        <button type="button" class="primary" @click=${prepare}>Prepare export</button></div>
    </section>` : nothing}
    ${file ? filePanel(file) : nothing}`;
  }

  return { open, view, reset: () => { scope = undefined; } };
}
