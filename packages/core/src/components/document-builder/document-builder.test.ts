import { describe, it, expect } from 'vitest';
import { DocumentBuilderEntry } from './document-builder.js';
import { documentSchema, SAMPLE_DOCUMENT } from './document-model.js';

describe('DocumentBuilder', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(DocumentBuilderEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(DocumentBuilderEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('accepts purpose-specific details without breaking older drafts', () => {
    const legacy = documentSchema.parse({ format: 'document', design: { title: 'Plan' }, sections: [{ heading: 'Summary', lines: ['Ready'] }] });
    expect(legacy.design.title).toBe('Plan');

    const personalized = documentSchema.parse({
      format: 'presentation',
      design: { title: 'Board update', subtitle: 'September', purpose: 'Decision briefing', organization: 'Agent UI Kit', preparedFor: 'Board of directors' },
      sections: [{ heading: 'Decision', lines: ['Approve the plan'] }],
    });
    expect(personalized.design).toMatchObject({ purpose: 'Decision briefing', subtitle: 'September', organization: 'Agent UI Kit', preparedFor: 'Board of directors' });
  });
});

import './document-builder.js';
import { describeExpandContract, type ExpandableElement } from '../../expandable.test-helper.js';

describeExpandContract({
  eventName: 'aui-document-builder-expand-requested',
  name: 'DocumentBuilder',
  surfaceName: 'Quarterly business review',
  mount: async (props) => {
    const el = document.createElement('aui-document-builder') as ExpandableElement & { document: unknown };
    el.document = SAMPLE_DOCUMENT;
    Object.assign(el, { state: 'ready', ...props });
    document.body.append(el);
    await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    return el;
  },
});

type Mounted = HTMLElement & { document: unknown; updateComplete: Promise<unknown> };
async function mountSheet(document: unknown): Promise<Mounted> {
  const el = document_create();
  el.document = document;
  Object.assign(el, { state: 'ready' });
  globalThis.document.body.append(el);
  await el.updateComplete;
  return el;
}
function document_create(): Mounted {
  return globalThis.document.createElement('aui-document-builder') as Mounted;
}
function sheetText(el: Mounted, selector: string) {
  return el.shadowRoot!.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}
async function press(el: Mounted, label: string) {
  const button = [...el.shadowRoot!.querySelectorAll('aui-button')].find(b => b.getAttribute('label') === label)!;
  button.dispatchEvent(new Event('click', { bubbles: true, composed: true }));
  await el.updateComplete;
}

describe('DocumentBuilder sheet', () => {
  it('pages the sheet the way the file is paged: title block on the first page, one page per section, the table last', async () => {
    const el = await mountSheet(SAMPLE_DOCUMENT);
    expect(sheetText(el, '.pager > span')).toBe('Page 1 of 3');
    expect(el.shadowRoot!.querySelector('.paper .title-block')).not.toBeNull();
    expect(sheetText(el, '.paper .section-title')).toBe('Executive summary');
    expect(sheetText(el, '.paper .page-content')).toContain('The team delivered the agreed milestones.');
    await press(el, 'Next');
    expect(sheetText(el, '.paper .section-title')).toBe('Next steps');
    expect(el.shadowRoot!.querySelector('.paper .title-block')).toBeNull();
    await press(el, 'Next');
    expect(sheetText(el, '.pager > span')).toBe('Page 3 of 3');
    expect(el.shadowRoot!.querySelectorAll('.paper tbody tr')).toHaveLength(2);
    el.remove();
  });

  it('gives the cover its own page when the cover option is on, with no running head', async () => {
    const el = await mountSheet({ ...SAMPLE_DOCUMENT, design: { ...SAMPLE_DOCUMENT.design, coverPage: true } });
    expect(sheetText(el, '.pager > span')).toBe('Page 1 of 4');
    expect(el.shadowRoot!.querySelector('.paper.title .title-page')).not.toBeNull();
    expect(el.shadowRoot!.querySelector('.paper .running-head')).toBeNull();
    expect(el.shadowRoot!.querySelector('.paper .page-content')).toBeNull();
    await press(el, 'Next');
    expect([...el.shadowRoot!.querySelectorAll('.paper .running-head span')].map(span => span.textContent)).toEqual(['Agent UI Kit', 'Page 2']);
    expect(sheetText(el, '.paper .section-title')).toBe('Executive summary');
    el.remove();
  });

  it('counts slides, not pages, for a deck', async () => {
    const el = await mountSheet({ ...SAMPLE_DOCUMENT, format: 'presentation' });
    expect(sheetText(el, '.pager > span')).toBe('Slide 1 of 3');
    el.remove();
  });

  it('shows the section being edited while the section editor is open', async () => {
    const el = await mountSheet(SAMPLE_DOCUMENT);
    await press(el, 'Next');
    await press(el, 'Next');
    await press(el, 'Edit sections');
    expect(sheetText(el, '.live-preview .paper .section-title')).toBe('Executive summary');
    el.remove();
  });

  it('ignores a late input event from a removed table row', async () => {
    const el = await mountSheet(SAMPLE_DOCUMENT);
    try {
      await press(el, 'Design Word');
      await press(el, 'More');
      await press(el, 'Edit table');
      const input = el.shadowRoot?.querySelector<HTMLInputElement>('input[aria-label="Row 2, Workstream"]');
      if (!input) throw new Error('The second row was not rendered.');

      const next = structuredClone(SAMPLE_DOCUMENT);
      next.table?.rows.pop();
      el.document = next;
      await el.updateComplete;
      expect(input.isConnected).toBe(false);

      let proposals = 0;
      el.addEventListener(DocumentBuilderEntry.events.ChangeRequested.browserName, () => {
        proposals += 1;
      });
      input.value = 'This row was removed';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      expect(proposals).toBe(0);
      expect(sheetText(el, '.table-editor .table-scroll')).not.toContain('This row was removed');
    } finally {
      el.remove();
    }
  });
});
