import { html } from 'lit';
import '../../../packages/core/dist/components/chart/chart.js';
import { type RecordEntry } from './record-fixtures.js';

function readingLabel(reading: RecordEntry['history'][number]) {
  if (reading.kind === 'missing') return 'Missing reading';
  const sign = reading.value > 0 ? '+' : '';
  return `${sign}${reading.value} mm`;
}

export function metric(record: RecordEntry) {
  const latest = record.history[2];
  const values = record.history.flatMap(reading => reading.kind === 'missing' ? [] : [reading.value]);
  const tone = latest.kind === 'current' ? 'neutral' : 'warning';
  return html`<section class="section" aria-labelledby="metric-heading">
    <div class="row-heading">
      <h3 id="metric-heading">Calibration variance</h3>
      <aui-status-pill tone=${tone} label=${latest.kind === 'current' ? 'Current' : latest.kind === 'stale' ? 'Stale' : 'Missing'}></aui-status-pill>
    </div>
    <p><strong>${readingLabel(latest)}</strong> · ${latest.date}${latest.kind === 'stale' ? ' (last reported)' : ''}</p>
    <aui-chart label="Variance over time (mm)" kind="bar"
      .categories=${record.history.map(reading => reading.date)}
      .series=${[{ name: 'Variance (mm)', values }]}></aui-chart>
  </section>`;
}
