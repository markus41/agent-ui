import { html, render } from 'lit';
import { ChartEntry } from '../../../packages/core/dist/components/chart/chart.js';
import '../../../packages/core/dist/components/timeline/timeline.js';
import { usageChart, usageEvents } from '../../../examples/mcp-workspace/usage-review.mjs';
import { labelFor, readings } from './usage-review-model.ts';

export function mountUsageEvidence(root: HTMLElement) {
  let reading = readings[0]!;

  function inspect(event: Event) {
    const data = ChartEntry.events.SelectionRequested.detail.safeParse(event instanceof CustomEvent ? event.detail : undefined);
    if (!data.success || data.data.kind !== 'point') return;
    const { category, series, value } = data.data;
    const next = readings.find(item => item.date === category && item.kind === series && item.runs === value);
    if (!next) return;
    reading = next;
    paint();
  }

  function paint() {
    render(html`<div class="usage-evidence">
      <section aria-labelledby="usage-chart-title">
        <h2 id="usage-chart-title">Usage history</h2>
        <aui-chart kind="line" label=${usageChart.label} note=${usageChart.note} category-kind="date"
          .categories=${usageChart.categories} .series=${usageChart.series}
          @aui-chart-selection-requested=${inspect}></aui-chart>
        <p>Choose a point or table value to read its event. December 10 has an estimate only.</p>
      </section>
      <section aria-labelledby="usage-events-title" class="usage-events">
        <h2 id="usage-events-title">Reading evidence</h2>
        <p role="status">${labelFor(reading)} · ${reading.runs} runs</p>
        <aui-timeline label="Selected reading timeline" .entries=${usageEvents(reading)}></aui-timeline>
      </section>
    </div>`, root);
  }

  paint();
}
