import { beforeEach, describe, expect, it } from 'vitest';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './pagination.js';
import { PaginationEntry, type Pagination } from './pagination.js';

async function mount(props: Partial<Pagination> = {}): Promise<Pagination> {
  const element = document.createElement('aui-pagination') as Pagination;
  Object.assign(element, { page: 7, pageCount: 24, siblingCount: 1, ...props });
  document.body.append(element);
  await element.updateComplete;
  return element;
}

function buttons(element: Pagination): HTMLButtonElement[] {
  return [...(element.shadowRoot?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
}

function pageButtons(element: Pagination): HTMLButtonElement[] {
  return [...(element.shadowRoot?.querySelectorAll<HTMLButtonElement>('.page') ?? [])];
}

function emittedParts(element: Pagination): Set<string> {
  const parts = new Set<string>();
  for (const node of element.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const part of (node.getAttribute('part') ?? '').split(/\s+/)) if (part) parts.add(part);
  }
  return parts;
}

describe('Pagination element', () => {
  beforeEach(() => {
    clearLocaleContext(document);
    document.body.innerHTML = '';
  });

  it('localizes navigation, page, and transient accessibility copy', async () => {
    const element = await mount({ state: 'streaming' });
    setLocaleContext(document, {
      locale: 'fr-FR',
      messages: ({ id, defaultMessage, values }) => {
        const translated: Record<string, string> = {
          'pagination.label': 'Pagination traduite',
          'pagination.previousPage': 'Page précédente',
          'pagination.nextPage': 'Page suivante',
          'pagination.state.streaming.title': 'Le total arrive',
          'pagination.state.streaming.detail': 'D’autres résultats peuvent arriver.',
        };
        if (id === 'pagination.currentPage') return `Page ${values.page}, page actuelle`;
        if (id === 'pagination.goToPage') return `Aller à la page ${values.page}`;
        return translated[id] ?? defaultMessage;
      },
    });
    await element.updateComplete;

    expect(element.shadowRoot?.querySelector('nav')?.getAttribute('aria-label')).toBe('Pagination traduite');
    expect(buttons(element)[0]?.getAttribute('aria-label')).toBe('Page précédente');
    expect(buttons(element).at(-1)?.getAttribute('aria-label')).toBe('Page suivante');
    expect(pageButtons(element).find((button) => button.getAttribute('aria-current'))?.getAttribute('aria-label')).toBe('Page 7, page actuelle');
    expect(pageButtons(element)[0]?.getAttribute('aria-label')).toBe('Aller à la page 1');
    expect(element.shadowRoot?.querySelector('.notice-title')?.textContent).toBe('Le total arrive');
    expect(element.shadowRoot?.querySelector('.notice-detail')?.textContent).toBe('D’autres résultats peuvent arriver.');
  });

  it('renders compact first, sibling, current, and last pages with inert gaps', async () => {
    const element = await mount();
    expect(pageButtons(element).map((button) => Number(button.textContent))).toEqual([1, 6, 7, 8, 24]);
    expect(element.shadowRoot?.querySelectorAll('.ellipsis')).toHaveLength(2);
    expect(element.shadowRoot?.querySelectorAll('a')).toHaveLength(0);
  });

  it('fills a one-page gap instead of hiding one page behind an ellipsis', async () => {
    const element = await mount({ page: 4, pageCount: 7, siblingCount: 1 });
    expect(pageButtons(element).map((button) => Number(button.textContent))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(element.shadowRoot?.querySelectorAll('.ellipsis')).toHaveLength(0);
  });

  it('names the navigation and marks exactly the accepted page current', async () => {
    const element = await mount();
    expect(element.shadowRoot?.querySelector('nav')?.getAttribute('aria-label')).toBe('Pagination');
    const current = pageButtons(element).filter((button) => button.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]?.getAttribute('aria-label')).toBe('Page 7, current page');
    expect(pageButtons(element)[0]?.getAttribute('aria-label')).toBe('Go to page 1');
  });

  it('uses labelled buttons rather than direct navigation links', async () => {
    const element = await mount();
    const controls = buttons(element);
    expect(controls.every((button) => button.type === 'button')).toBe(true);
    expect(controls.every((button) => Boolean(button.getAttribute('aria-label')))).toBe(true);
    expect(element.shadowRoot?.querySelector('a')).toBeNull();
  });

  it('reports previous, next, and numbered requests without changing host state', async () => {
    const element = await mount();
    const requested: number[] = [];
    element.addEventListener('aui-page-requested', (event) => {
      requested.push((event as CustomEvent<{ page: number }>).detail.page);
    });

    buttons(element).find((button) => button.getAttribute('aria-label') === 'Go to previous page')?.click();
    buttons(element).find((button) => button.getAttribute('aria-label') === 'Go to next page')?.click();
    pageButtons(element).find((button) => button.textContent?.trim() === '24')?.click();
    await element.updateComplete;

    expect(requested).toEqual([6, 8, 24]);
    expect(element.page).toBe(7);
  });

  it('does not report the already-current page', async () => {
    const element = await mount();
    let requests = 0;
    element.addEventListener('aui-page-requested', () => requests += 1);
    pageButtons(element).find((button) => button.getAttribute('aria-current') === 'page')?.click();
    expect(requests).toBe(0);
  });

  it('keeps focus on the requested page when the host accepts it', async () => {
    const element = await mount();
    const requested = pageButtons(element).find((button) => button.textContent?.trim() === '8');
    element.addEventListener('aui-page-requested', (event) => {
      element.page = (event as CustomEvent<{ page: number }>).detail.page;
    });

    requested?.focus();
    requested?.click();
    await element.updateComplete;

    expect(element.page).toBe(8);
    expect(element.shadowRoot?.activeElement?.getAttribute('aria-label')).toBe('Page 8, current page');
  });

  it('disables only the unavailable edge control', async () => {
    const first = await mount({ page: 1, pageCount: 3 });
    const firstControls = first.shadowRoot!.querySelectorAll<HTMLButtonElement>('.control');
    expect(firstControls[0]?.disabled).toBe(true);
    expect(firstControls[1]?.disabled).toBe(false);

    const last = await mount({ page: 3, pageCount: 3 });
    const lastControls = last.shadowRoot!.querySelectorAll<HTMLButtonElement>('.control');
    expect(lastControls[0]?.disabled).toBe(false);
    expect(lastControls[1]?.disabled).toBe(true);
  });

  it('renders zero pages as empty rather than an empty navigation landmark', async () => {
    const element = await mount({ page: 1, pageCount: 0 });
    expect(element.shadowRoot?.querySelector('nav')).toBeNull();
    expect(element.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('fails visibly for invalid page bounds and sibling counts', async () => {
    for (const props of [
      { page: 0, pageCount: 2 },
      { page: 3, pageCount: 2 },
      { page: 1.5, pageCount: 2 },
      { page: 1, pageCount: 2, siblingCount: -1 },
    ]) {
      const element = await mount(props);
      expect(element.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      element.remove();
    }
  });

  it('coerces an unknown designed state to the error state', async () => {
    const element = await mount({ state: 'pending' as Pagination['state'] });
    expect(element.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('retains known pages but blocks requests throughout transient states', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const element = await mount({ state });
      const requested: unknown[] = [];
      element.addEventListener('aui-page-requested', (event) => requested.push(event));

      expect(element.shadowRoot?.querySelector('nav')).not.toBeNull();
      expect(element.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
      expect(buttons(element).every((button) => button.disabled)).toBe(true);
      buttons(element)[0]?.click();
      expect(requested).toEqual([]);
      element.remove();
    }
  });

  it('keeps native list items in the accessibility tree', async () => {
    const element = await mount();
    const style = [...(element.shadowRoot?.adoptedStyleSheets ?? [])]
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    expect(style).not.toMatch(/\.item\s*\{[^}]*display:\s*contents/s);
    expect(element.shadowRoot?.querySelectorAll('ul > li').length).toBeGreaterThan(0);
  });

  it('overlays transient status without adding a second layout row', async () => {
    const element = await mount({ state: 'streaming' });
    const style = [...(element.shadowRoot?.adoptedStyleSheets ?? [])]
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    expect(style).toMatch(/\.root\s*\{[^}]*position:\s*relative/s);
    expect(style).toMatch(/\.state-notice\s*\{[^}]*position:\s*absolute/s);
    expect(element.shadowRoot?.querySelector('.list')).not.toBeNull();
  });
});

describe('Pagination entry', () => {
  it('declares all five non-ready states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(PaginationEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop and the request detail', () => {
    for (const schema of Object.values(PaginationEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(PaginationEntry.events.PageRequested?.detail.shape.page?.description).toBeTruthy();
  });

  it('has no projected children and no direct personalization surface', () => {
    expect(PaginationEntry.acceptsChildren).toBe(false);
    expect(PaginationEntry.personalization).toBeNull();
  });

  it('emits exactly the parts it declares across ready and designed states', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      const element = await mount({ state });
      for (const part of emittedParts(element)) seen.add(part);
      element.remove();
    }
    expect([...seen].sort()).toEqual([...PaginationEntry.parts].sort());
  });
});
