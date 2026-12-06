import { describe, it, expect, beforeEach } from 'vitest';
import './output-tray.js';
import { OutputTrayEntry, type OutputTray, type OutputArtifact } from './output-tray.js';

const ITEMS: readonly OutputArtifact[] = [
  { key: 'file-1', title: 'Quarterly account review.pptx', artifactType: 'PPTX', createdLabel: 'Created 3:45 PM' },
  {
    key: 'file-2',
    title: 'Renewal terms summary.docx',
    artifactType: 'DOCX',
    createdLabel: 'Created 3:47 PM',
    note: 'Built from the answer — review before sharing',
  },
  { key: 'file-3', title: 'Pipeline export.xlsx', artifactType: 'XLSX', createdLabel: 'Created 3:52 PM' },
];

async function mount(props: Partial<OutputTray> = {}): Promise<OutputTray> {
  const el = document.createElement('aui-output-tray') as OutputTray;
  Object.assign(el, { items: ITEMS, label: 'Files created', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function chips(el: OutputTray): HTMLButtonElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip') ?? [])];
}

function overflow(el: OutputTray): HTMLButtonElement | null {
  return el.shadowRoot?.querySelector<HTMLButtonElement>('.overflow') ?? null;
}

function part(el: OutputTray, name: string): Element | null {
  return el.shadowRoot?.querySelector(`[part~='${name}']`) ?? null;
}

describe('OutputTray element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows one chip per file, with its type and title', async () => {
    const el = await mount();
    expect(chips(el).map((chip) => chip.querySelector('.chip-title')?.textContent?.trim())).toEqual([
      'Quarterly account review.pptx',
      'Renewal terms summary.docx',
      'Pipeline export.xlsx',
    ]);
    expect(chips(el).map((chip) => chip.querySelector('.chip-type')?.textContent?.trim())).toEqual([
      'PPTX',
      'DOCX',
      'XLSX',
    ]);
  });

  it('shows the optional created time and caution note only when supplied', async () => {
    const el = await mount();
    expect(chips(el)[0]?.querySelector('.chip-meta')?.textContent?.trim()).toBe('Created 3:45 PM');
    expect(chips(el)[0]?.querySelector('.chip-note')).toBeNull();
    expect(chips(el)[1]?.querySelector('.chip-note')?.textContent?.trim()).toBe(
      'Built from the answer — review before sharing',
    );
  });

  it('names the row for a screen reader, and omits the reference when unlabelled', async () => {
    const named = await mount();
    expect(part(named, 'chips')?.getAttribute('aria-labelledby')).toBe('output-tray-label');

    const bare = await mount({ label: '' });
    expect(part(bare, 'chips')?.hasAttribute('aria-labelledby')).toBe(false);
    expect(part(bare, 'label')?.hasAttribute('hidden')).toBe(true);
  });

  it('reports which file was asked for, and nothing else', async () => {
    const el = await mount();
    const detail: unknown[] = [];
    el.addEventListener('aui-output-item-open-requested', (event) =>
      detail.push((event as CustomEvent).detail),
    );
    chips(el)[1]!.click();
    expect(detail).toEqual([{ key: 'file-2' }]);
  });

  it('never navigates: no chip is a link', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelectorAll('a').length).toBe(0);
    expect(chips(el).every((chip) => chip.tagName === 'BUTTON')).toBe(true);
  });

  it('collapses past max into a count of what is not shown', async () => {
    const el = await mount({ max: 2 });
    expect(chips(el)).toHaveLength(2);
    expect(overflow(el)?.textContent?.trim()).toBe('+1 more');
    expect(overflow(el)?.getAttribute('aria-expanded')).toBe('false');
  });

  it('reveals the rest when the overflow is pressed, without reporting anything', async () => {
    const el = await mount({ max: 2 });
    const reported: unknown[] = [];
    el.addEventListener('aui-output-item-open-requested', () => reported.push(true));

    overflow(el)!.click();
    await el.updateComplete;
    expect(chips(el)).toHaveLength(3);
    expect(overflow(el)?.textContent?.trim()).toBe('Show fewer');

    overflow(el)!.click();
    await el.updateComplete;
    expect(chips(el)).toHaveLength(2);
    expect(reported).toEqual([]);
  });

  it('offers no overflow when everything already fits', async () => {
    const el = await mount();
    expect(overflow(el)).toBeNull();
  });

  it('treats a duplicate key as an error rather than silently deduping', async () => {
    const el = await mount({
      items: [
        { key: 'dup', title: 'One', artifactType: 'DOCX' },
        { key: 'dup', title: 'Two', artifactType: 'PPTX' },
      ],
    });
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
  });

  it('treats an item missing a title or type as an error', async () => {
    const el = await mount({
      items: [{ key: 'bad', title: '', artifactType: 'DOCX' } as unknown as OutputArtifact],
    });
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
  });

  it('is empty with zero items, and invites the action rather than reporting emptiness', async () => {
    const el = await mount({ items: [] });
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('empty');
    expect(part(el, 'state')?.textContent).toContain('Ask for a file');
  });

  it('keeps the chips already made while more are still arriving', async () => {
    const el = await mount({ state: 'streaming' });
    expect(part(el, 'root')).not.toBeNull();
    expect(chips(el).length).toBeGreaterThan(0);
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('streaming');
  });

  it('keeps the chips under offline and marks them stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(chips(el).length).toBeGreaterThan(0);
    expect(part(el, 'state')?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('draws a label bar over a row of chip bars while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = part(el, 'state')?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-row > .sk-line').length).toBe(3);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'grounded' as OutputTray['state'] });
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('OutputTray entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(OutputTrayEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(OutputTrayEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('reports an opaque key and never a decision', () => {
    expect(Object.keys(OutputTrayEntry.events)).toEqual(['ItemOpenRequested']);
    expect(Object.keys(OutputTrayEntry.events.ItemOpenRequested!.detail.shape)).toEqual(['key']);
  });

  it('declares exactly the parts it emits', () => {
    expect([...OutputTrayEntry.parts].sort()).toEqual(
      [
        'chip',
        'chip-meta',
        'chip-note',
        'chip-title',
        'chip-type',
        'chips',
        'label',
        'overflow',
        'root',
        'state',
        'state-action',
        'state-glyph',
      ].sort(),
    );
  });

  it('opts out of personalization explicitly', () => {
    expect(OutputTrayEntry.personalization).toBeNull();
  });

  it('previews more items than it shows, so the overflow is a reachable state', () => {
    const preview = OutputTrayEntry.props.parse(OutputTrayEntry.preview!.props);
    expect((preview.items as unknown[]).length).toBeGreaterThan(preview.max as number);
  });
});
