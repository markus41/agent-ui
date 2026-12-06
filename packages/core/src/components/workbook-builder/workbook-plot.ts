import { html, svg, nothing } from 'lit';
const COLORS = ['var(--aui-series-1, #3987e5)', 'var(--aui-series-2, #d95926)', 'var(--aui-series-3, #199e70)', 'var(--aui-series-4, #c98500)', 'var(--aui-series-5, #d55181)', 'var(--aui-series-6, #9085e9)'];
const color = (i: number) => COLORS[i % COLORS.length]!;
export function renderWorkbookPlot(categories: string[], series: {
    name: string;
    values: (number | null)[];
}[], kind: string, legend: boolean, labels: boolean, valueTable = true) {
    const numbers = series.flatMap(s => s.values).filter((v): v is number => v !== null);
    if (!numbers.length)
        return html `<p>No numeric observations.</p>`;
    if (categories.length > 200)
        return html `<p>The workbook keeps all ${categories.length} categories. Use a smaller source table for a chart preview.</p>`;
    const pie = kind === 'pie' || kind === 'doughnut';
    if (pie && (series.length !== 1 || numbers.some(v => v < 0) || numbers.reduce((a, b) => a + b, 0) <= 0))
        return html `<p>Choose one series of nonnegative parts for this chart.</p>`;
    const n = categories.length;
    let min = Math.min(0, ...numbers), max = Math.max(0, ...numbers);
    if (kind === 'stackedBar') {
        min = Math.min(0, ...categories.map((_, i) => series.reduce((a, s) => a + Math.min(0, s.values[i] ?? 0), 0)));
        max = Math.max(0, ...categories.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.values[i] ?? 0), 0)));
    }
    if (!Number.isFinite(max - min)) return html`<p>The values exceed the chart preview range. Inspect the source data.</p>`;
    const span = max - min || 1, y = (v: number) => 145 - (v - min) / span * 120, x = (i: number) => 35 + (i + .5) * 285 / n;
    let angle = -Math.PI / 2;
    const drawing = pie ? series[0]!.values.map((v, i) => {
        if (v === null || v === 0)
            return svg ``;
        const total = numbers.reduce((a, b) => a + b, 0), next = angle + v / total * Math.PI * 2;
        const path = v === total ? svg `<circle cx="180" cy="85" r="65" fill=${color(i)}></circle>` : svg `<path d=${`M180,85 L${180 + 65 * Math.cos(angle)},${85 + 65 * Math.sin(angle)} A65,65 0 ${v / total > .5 ? 1 : 0} 1 ${180 + 65 * Math.cos(next)},${85 + 65 * Math.sin(next)} Z`} fill=${color(i)}><title>${categories[i]}: ${v}</title></path>`;
        angle = next;
        return path;
    }) : series.map((s, j) => {
        if (kind === 'line' || kind === 'area') {
            let path = '', connected = false;
            const areas = [];
            for (let i = 0; i < n; i++) {
                const v = s.values[i];
                if (v == null) {
                    connected = false;
                    continue;
                }
                path += (connected ? ' L' : ' M') + x(i) + ',' + y(v);
                connected = true;
                if (kind === 'area' && i > 0 && s.values[i - 1] != null)
                    areas.push(svg `<path d=${`M${x(i - 1)},${y(0)} L${x(i - 1)},${y(s.values[i - 1]!)} L${x(i)},${y(v)} L${x(i)},${y(0)} Z`} fill=${color(j)} opacity=".2"></path>`);
            }
            return svg `${areas}<path d=${path} stroke=${color(j)} stroke-width="2" fill="none"></path>${s.values.map((v,i)=>v===null?svg``:svg`<circle cx=${x(i)} cy=${y(v)} r="2.5" fill=${color(j)}><title>${categories[i]}: ${v}</title></circle>${labels&&n<=12?svg`<text x=${x(i)} y=${y(v)-5} text-anchor="middle" font-size="16" fill="var(--aui-text, #f7f9fc)">${new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1}).format(v)}</text>`:svg``}`)}`;
        }
        return s.values.map((v, i) => {
            if (v === null)
                return svg ``;
            const stacked = kind === 'stackedBar', base = stacked ? series.slice(0, j).reduce((a, s) => a + (v >= 0 ? Math.max(0, s.values[i] ?? 0) : Math.min(0, s.values[i] ?? 0)), 0) : 0;
            const width = 210 / n / (stacked ? 1 : series.length), horizontal = kind === 'horizontalBar', zero = 35 + (0 - min) / span * 285, end = 35 + (v - min) / span * 285;
            return svg `<rect x=${horizontal ? Math.min(zero, end) : x(i) - 105 / n + (stacked ? 0 : j * width)} y=${horizontal ? 20 + i * 125 / n + j * 95 / n / series.length : y(Math.max(base, base + v))} width=${horizontal ? Math.abs(end - zero) : width} height=${horizontal ? 95 / n / series.length : Math.abs(y(base + v) - y(base))} fill=${color(j)}><title>${categories[i]}: ${v}</title></rect>${labels && n <= 12 ? svg `<text x=${horizontal ? Math.max(zero, end) + 4 : x(i)} y=${horizontal ? 25 + i * 125 / n : y(base + v) - 4} font-size="16" fill="var(--aui-text, #f7f9fc)">${new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v)}</text>` : svg ``}`;
        });
    });
    return html `<svg viewBox="0 0 360 175" preserveAspectRatio=${pie?"xMidYMid meet":"none"} role="img" aria-label=${series.map(s => s.name).join(', ')}>${drawing}${kind === 'doughnut' ? svg `<circle cx="180" cy="85" r="40" fill="var(--aui-surface-raised, #0b1521)"></circle>` : svg ``}</svg>${!pie && kind!=="horizontalBar" && n<=12 ? html`<div class="categories" style=${`grid-template-columns:repeat(${n},minmax(0,1fr))`}>${categories.map(name=>html`<span title=${name}>${name}</span>`)}</div>` : html``}${legend || pie&&labels ? html `<div class="legend">${(pie ? categories : series.map(s => s.name)).map((name, i) => html `<span><i style=${`background:${color(i)}`}></i>${name}${pie&&labels?`: ${series[0]!.values[i]===null?'Not available':new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(series[0]!.values[i]!)}`:''}</span>`)}</div>` : html ``}
    ${valueTable ? html`<details><summary>Show chart values</summary><div class="table-scroll"><table><thead><tr><th>Category</th>${series.map(s=>html`<th>${s.name}</th>`)}</tr></thead><tbody>${categories.map((category,i)=>html`<tr><th>${category}</th>${series.map(s=>html`<td>${s.values[i]??'Not available'}</td>`)}</tr>`)}</tbody></table></div></details>` : nothing}`;
}
