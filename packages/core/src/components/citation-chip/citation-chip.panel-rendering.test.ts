import { describe, it, expect } from 'vitest';
import './citation-chip.js';
import type { CitationChip } from './citation-chip.js';

/**
 * Regression coverage for a real rendering defect found while building this
 * component, kept here (rather than folded into `citation-chip.test.ts`) as
 * a standalone record of the failure mode.
 *
 * The panel was originally built as one `html` template containing roughly a
 * dozen sibling `${condition ? html\`...\` : nothing}` expressions in a row,
 * separated only by template whitespace — the same shape
 * `renderArrivingLayout` and `stateBody` in `surface-element.ts` already
 * document a happy-dom parser hazard for ("a template that OPENS with a
 * binding"). Under vitest's happy-dom environment, every conditional after
 * the first two rendered as empty text even though the backing getters
 * returned the right values — proven by logging the getters and the DOM side
 * by side and finding the getters correct and the DOM empty. `renderReady`
 * now builds the panel's optional lines as an array
 * (`renderSourceDetails`) and interpolates that array as ONE child binding —
 * the same shape `aui-source-chips` already uses for its chip row
 * (`${visible.map(...)}${this.renderOverflow()}`) — which does not exhibit
 * the defect.
 */
describe('CitationChip panel rendering (array-of-nodes, not chained ternaries)', () => {
  it('renders every populated optional field, not just the first one or two', async () => {
    const el = document.createElement('aui-citation-chip') as CitationChip;
    Object.assign(el, {
      ordinal: 1,
      claim: 'Revenue grew 12% this quarter.',
      source: {
        title: 'Q3 board pack.docx',
        kind: 'stored',
        url: 'https://example.invalid/q3',
        evidence: { supportLabel: 'Directly quoted', excerpt: 'Revenue grew twelve percent.' },
        descriptor: { provider: 'SharePoint', itemType: 'Document', owner: 'Finance' },
      },
    });
    document.body.append(el);
    await el.updateComplete;

    const panel = el.shadowRoot?.querySelector('.panel');
    const text = (selector: string): string | undefined =>
      panel?.querySelector(selector)?.textContent?.trim();

    // Every one of these lives after at least two other conditional bindings
    // in source order — exactly the position that silently went empty before
    // the array refactor.
    expect(text('.panel-title')).toBe('Q3 board pack.docx');
    expect(text('.panel-kind')).toBe('Stored in your workspace');
    expect(text('.panel-support')).toBe('Directly quoted');
    expect(text('.panel-claim')).toContain('Revenue grew 12% this quarter.');
    expect(text('.panel-excerpt')).toContain('Revenue grew twelve percent.');
    expect(text('.panel-provenance')).toBe('SharePoint · Document');
    expect(text('.panel-metadata')).toBe('Owner: Finance');
  });
});
