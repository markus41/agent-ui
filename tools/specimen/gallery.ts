/**
 * A live executive dashboard, built from the real components.
 *
 * Nothing here reimplements a component: every tile, chart, table and step is
 * an actual custom element from packages/core, themed only through the
 * `--aui-*` contract. The controls drive `toTokenOverrides` — the same
 * function a host calls — so what you change is what a real tenant or a real
 * person would change, not a mock of it.
 */

import '@ahling_dev/agent-ui-core/components/surface-shell';
import '@ahling_dev/agent-ui-core/components/data-grid';
import '@ahling_dev/agent-ui-core/components/tool-call-card';
import '@ahling_dev/agent-ui-core/components/stat-tile';
import '@ahling_dev/agent-ui-core/components/chart';
import type {
  DataGrid,
  GridColumn,
  GridRow,
} from '@ahling_dev/agent-ui-core/components/data-grid';
import type { ToolCallCard } from '@ahling_dev/agent-ui-core/components/tool-call-card';
import type { StatTile } from '@ahling_dev/agent-ui-core/components/stat-tile';
import type { Chart } from '@ahling_dev/agent-ui-core/components/chart';
import { toTokenOverrides, type UserPreferences } from '@ahling_dev/agent-ui-tokens';

const QUARTERS = ['Q3 24', 'Q4 24', 'Q1 25', 'Q2 25', 'Q3 25', 'Q4 25', 'Q1 26', 'Q2 26'];

type TileSpec = Pick<StatTile, 'label' | 'value' | 'delta' | 'polarity' | 'caption' | 'trend'> &
  Partial<Pick<StatTile, 'unit' | 'state'>>;

const TILES: TileSpec[] = [
  {
    label: 'Recognised revenue',
    value: 4_182_000,
    unit: 'USD',
    delta: 11.4,
    polarity: 'up-is-good',
    caption: 'vs. Q1 26',
    trend: [2.1, 2.4, 2.3, 2.9, 3.2, 3.1, 3.75, 4.18],
  },
  {
    label: 'Unbilled backlog',
    value: 1_284_000,
    unit: 'USD',
    delta: 18.9,
    polarity: 'up-is-bad',
    caption: 'work delivered, not yet invoiced',
    trend: [0.7, 0.75, 0.82, 0.79, 0.94, 1.02, 1.08, 1.28],
  },
  {
    label: 'Gross margin',
    value: '41.2%',
    delta: -2.6,
    polarity: 'up-is-good',
    caption: 'vs. 43.8% last quarter',
    trend: [44.1, 44.6, 43.9, 44.2, 43.5, 43.8, 42.4, 41.2],
  },
  {
    label: 'Days sales outstanding',
    value: 63,
    unit: 'days',
    delta: 9.2,
    polarity: 'up-is-bad',
    caption: 'target is 45',
    trend: [51, 49, 53, 55, 54, 58, 58, 63],
  },
];

const REVENUE_SERIES = [
  { name: 'Recognised', values: [2_100, 2_400, 2_300, 2_900, 3_200, 3_100, 3_750, 4_182] },
  { name: 'Invoiced', values: [2_050, 2_250, 2_410, 2_720, 3_050, 3_240, 3_410, 3_640] },
  { name: 'Collected', values: [1_980, 2_120, 2_280, 2_540, 2_880, 2_960, 3_180, 3_290] },
];

const MIX_SERIES = [
  { name: 'Delivery', values: [980, 1_120, 1_060, 1_340, 1_510, 1_480, 1_760, 1_940] },
  { name: 'Licence', values: [620, 700, 690, 880, 960, 940, 1_180, 1_320] },
  { name: 'Support', values: [500, 580, 550, 680, 730, 680, 810, 922] },
];

const PIPELINE_SERIES = [
  { name: 'Weighted pipeline', values: [1_240, 1_410, 1_190, 1_620, 1_880, 1_540, 2_010, 2_240] },
];

const INVOICE_COLUMNS: GridColumn[] = [
  { key: 'client', label: 'Client' },
  { key: 'project', label: 'Project' },
  { key: 'due', label: 'Due' },
  { key: 'amount', label: 'Amount', kind: 'number' },
  { key: 'status', label: 'Status', kind: 'badge' },
  { key: 'owner', label: 'Owner', sortable: false },
];

const INVOICE_ROWS: GridRow[] = [
  { client: 'Fabrikam Rail', project: 'Wagon inspection', due: '2026-07-30', amount: 213_900, status: { value: 'Overdue 13d', tone: 'danger' }, owner: 'Markus' },
  { client: 'Northwind Freight', project: 'Depot rollout', due: '2026-08-04', amount: 48_200, status: { value: 'Overdue 8d', tone: 'danger' }, owner: 'Brad' },
  { client: 'Contoso Industrial', project: 'Line-2 telemetry', due: '2026-08-19', amount: 127_500, status: { value: 'Sent', tone: 'info' }, owner: 'Markus' },
  { client: 'Litware Terminals', project: 'Gate automation', due: '2026-08-28', amount: 76_050, status: { value: 'Awaiting PO', tone: 'warning' }, owner: 'Sam' },
  { client: 'Tailspin Haulage', project: 'Driver app', due: '2026-09-01', amount: 33_400, status: { value: 'Paid', tone: 'success' }, owner: 'Sam' },
  { client: 'Adventure Logistics', project: 'Yard scheduling', due: '2026-08-22', amount: 9_640, status: { value: 'Draft' }, owner: 'Brad' },
];

const RISK_COLUMNS: GridColumn[] = [
  { key: 'project', label: 'Project' },
  { key: 'burn', label: 'Burn %', kind: 'number' },
  { key: 'eac', label: 'EAC drift %', kind: 'number' },
  { key: 'rag', label: 'RAG', kind: 'badge' },
];

const RISK_ROWS: GridRow[] = [
  { project: 'Wagon inspection', burn: 94, eac: 18, rag: { value: 'Red', tone: 'danger' } },
  { project: 'Depot rollout', burn: 88, eac: 11, rag: { value: 'Amber', tone: 'warning' } },
  { project: 'Line-2 telemetry', burn: 61, eac: 2, rag: { value: 'Green', tone: 'success' } },
  { project: 'Gate automation', burn: 34, eac: -3, rag: { value: 'Green', tone: 'success' } },
];

type StepSpec = Pick<ToolCallCard, 'toolName' | 'phase' | 'summary'> &
  Partial<Pick<ToolCallCard, 'input' | 'output' | 'errorText' | 'durationMs'>>;

const STEPS: StepSpec[] = [
  {
    toolName: 'get_receivables',
    phase: 'succeeded',
    summary: 'Read 41 open invoices and aged them',
    input: { asOf: '2026-08-12', status: 'open' },
    output: { count: 41, overdue: 4, overdueValue: 370_340 },
    durationMs: 812,
  },
  {
    toolName: 'send_invoice_batch',
    phase: 'awaiting-approval',
    summary: 'Send 4 overdue invoices totalling $370,340',
    input: {
      invoices: ['INV-2211', 'INV-2214', 'INV-2219', 'INV-2226'],
      total: 370_340,
      recipients: 'billing contact on file',
    },
  },
  {
    toolName: 'update_forecast',
    phase: 'failed',
    summary: 'Write revised EAC to Fabrikam Rail',
    input: { project: 'Wagon inspection', eac: 252_400 },
    errorText:
      'The project is locked for period close until 15 Aug. Reopen the period, or write the revision as a change request instead.',
    durationMs: 1_105,
  },
];

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}

/**
 * Tenant brands, expressed only as preference axes — never as raw CSS.
 *
 * A brand carries an accent and nothing else. Theme is a separate axis the
 * reader owns, so a tenant's brand does not drag someone out of the light
 * mode they chose; the two compose instead of one overriding the other.
 */
const BRANDS: Record<string, { label: string; accent: string }> = {
  aui: { label: 'Agent UI Kit', accent: '#3dd6d0' },
  northwind: { label: 'Northwind', accent: '#8b7dff' },
  fabrikam: { label: 'Fabrikam', accent: '#f2b544' },
  meridian: { label: 'Meridian', accent: '#2f6fed' },
};

const THEMES: { value: NonNullable<UserPreferences['theme']>; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'truedark', label: 'True dark' },
];

// Open in whichever theme the reader is already in. The library treats theme
// as a preference axis, and the reader's OS setting is a preference they have
// already expressed — asking them to state it twice is the wrong default.
const prefersLight =
  typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches;

const prefs: UserPreferences = {
  accent: BRANDS.aui!.accent,
  theme: prefersLight ? 'light' : 'dark',
};

let hiddenColumns: string[] = [];
let preferTable = false;

function apply(): void {
  const root = document.documentElement;
  root.setAttribute('data-theme', prefs.theme ?? 'dark');

  // Apply the preference layer both to the page and to each shell. The page
  // covers free-standing components; direct shell values make the specimen
  // mirror a real per-widget host. root.css intentionally does not reset a
  // branded element's token cascade, so this is an explicit local choice, not
  // a repair for a shadowed inherited value.
  const overrides = Object.entries(toTokenOverrides(prefs));
  const targets: HTMLElement[] = [root, ...document.querySelectorAll<HTMLElement>('[data-brand-strength]')];
  for (const target of targets) {
    for (const [token, value] of overrides) {
      target.style.setProperty(token, value);
    }
  }

  for (const grid of document.querySelectorAll<DataGrid>('aui-data-grid')) {
    grid.hiddenColumns = hiddenColumns;
    grid.density = prefs.density === 'compact' ? 'compact' : 'comfortable';
  }
  for (const chart of document.querySelectorAll<Chart>('aui-chart')) {
    chart.preferTable = preferTable;
  }
}

function control(label: string, node: Node): HTMLElement {
  return h('label', { class: 'control' }, h('span', {}, label), node as Node);
}

function buildControls(): HTMLElement {
  const brand = h('select', {});
  for (const [key, value] of Object.entries(BRANDS)) {
    brand.append(h('option', { value: key }, value.label));
  }
  brand.addEventListener('change', () => {
    prefs.accent = BRANDS[brand.value]!.accent;
    apply();
  });

  const theme = h('select', {});
  for (const entry of THEMES) {
    const option = h('option', { value: entry.value }, entry.label);
    if (entry.value === prefs.theme) option.setAttribute('selected', '');
    theme.append(option);
  }
  theme.addEventListener('change', () => {
    prefs.theme = theme.value as NonNullable<UserPreferences['theme']>;
    apply();
  });

  const density = h('select', {});
  for (const value of ['comfortable', 'compact', 'spacious']) {
    density.append(h('option', { value }, value));
  }
  density.addEventListener('change', () => {
    prefs.density = density.value as NonNullable<UserPreferences['density']>;
    apply();
  });

  const scale = h('input', { type: 'range', min: '0.85', max: '1.6', step: '0.05', value: '1' });
  scale.addEventListener('input', () => {
    prefs.textScale = Number(scale.value);
    apply();
  });

  const owner = h('input', { type: 'checkbox' });
  owner.addEventListener('change', () => {
    hiddenColumns = owner.checked ? ['owner', 'project'] : [];
    apply();
  });

  const numbers = h('input', { type: 'checkbox' });
  numbers.addEventListener('change', () => {
    preferTable = numbers.checked;
    apply();
  });

  return h(
    'div',
    { class: 'controls' },
    control('Tenant brand', brand),
    control('Theme', theme),
    control('Density', density),
    control('Text size', scale),
    control('Hide owner + project', owner),
    control('Numbers, not charts', numbers),
  );
}

function tile(spec: TileSpec): StatTile {
  const el = document.createElement('aui-stat-tile') as StatTile;
  Object.assign(el, spec);
  return el;
}

function chart(spec: Pick<Chart, 'kind' | 'label' | 'categories' | 'series'> & Partial<Chart>): Chart {
  const el = document.createElement('aui-chart') as Chart;
  Object.assign(el, spec);
  return el;
}

function grid(props: {
  columns: GridColumn[];
  rows: GridRow[];
  label: string;
  state?: DataGrid['state'];
  selectable?: boolean;
}): DataGrid {
  const el = document.createElement('aui-data-grid') as DataGrid;
  el.columns = props.columns;
  el.rows = props.rows;
  el.label = props.label;
  el.state = props.state ?? 'ready';
  el.selectable = props.selectable ?? false;
  return el;
}

function step(spec: StepSpec): ToolCallCard {
  const el = document.createElement('aui-tool-call-card') as ToolCallCard;
  Object.assign(el, spec);
  return el;
}

function section(title: string, note: string, layout: string, ...kids: Node[]): HTMLElement {
  return h(
    'section',
    {},
    h('h2', {}, title),
    h('p', { class: 'note' }, note),
    h('div', { class: layout }, ...kids),
  );
}

function mount(): void {
  const app = document.querySelector('#app');
  if (!app) return;

  const shell = document.createElement('aui-surface-shell');
  shell.setAttribute('display-mode', 'fullscreen');
  shell.setAttribute('brand-strength', 'brand-forward');

  shell.append(
    h(
      'div',
      { class: 'page' },
      h(
        'header',
        {},
        h('p', { class: 'eyebrow' }, 'Quarter to date - Q2 2026'),
        h('h1', {}, 'Revenue and receivables'),
        h(
          'p',
          { class: 'lede' },
          'Every surface below is rendered by the library. The controls re-theme and re-shape it live.',
        ),
        buildControls(),
      ),

      // The summary comes before the detail: a dashboard is scanned, not read.
      section('', '', 'kpis', ...TILES.map(tile)),

      section(
        'Where the money is',
        'Recognised, invoiced and collected on one axis because they are the same measure at three stages. Hover for a period.',
        'stack',
        chart({
          kind: 'line',
          label: 'Revenue through the cycle',
          note: 'USD thousands, by quarter',
          categories: QUARTERS,
          series: REVENUE_SERIES,
        }),
      ),

      section(
        'What it is made of',
        'Composition and pipeline as two charts, never two axes on one.',
        'split',
        chart({
          kind: 'stacked-bar',
          label: 'Revenue mix',
          note: 'USD thousands, by quarter',
          categories: QUARTERS,
          series: MIX_SERIES,
        }),
        chart({
          kind: 'bar',
          label: 'Weighted pipeline',
          note: 'USD thousands, by quarter',
          categories: QUARTERS,
          series: PIPELINE_SERIES,
        }),
      ),

      section(
        'What needs a decision',
        'The steps taken to build this view. The approval is open because nothing moves until you answer it.',
        'stack',
        ...STEPS.map(step),
      ),

      section(
        'Open invoices',
        'Press a heading to sort. Numbers align and compare down the column.',
        'stack',
        grid({ columns: INVOICE_COLUMNS, rows: INVOICE_ROWS, label: 'Open invoices', selectable: true }),
      ),

      section(
        'Delivery risk',
        'Still arriving, so it shows what it has alongside the notice rather than an empty frame.',
        'stack',
        grid({ columns: RISK_COLUMNS, rows: RISK_ROWS, label: 'Projects at risk', state: 'streaming' }),
      ),

      section(
        'The designed states',
        'Every component ships all five. The interval between asking and answering is most of an agent interaction.',
        'split',
        chart({ kind: 'line', label: 'Loading', categories: QUARTERS, series: PIPELINE_SERIES, state: 'loading' }),
        chart({ kind: 'line', label: 'Nothing to plot', categories: [], series: [], state: 'empty' }),
        grid({ columns: RISK_COLUMNS, rows: [], label: 'Could not load', state: 'error' }),
        tile({ label: 'Margin', value: 0, delta: null, polarity: 'neutral', caption: '', trend: [], state: 'offline' }),
      ),
    ),
  );

  app.append(shell);
  apply();
}

mount();
