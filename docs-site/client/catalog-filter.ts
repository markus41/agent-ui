import { ReactiveElement } from 'lit';
import { searchTerms, searchText } from './palette.ts';

const all = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) =>
  [...root.querySelectorAll<T>(selector)];

function showMatchingGroup(group: HTMLElement, filtering: boolean) {
  group.hidden = all('[data-search-item]', group).every(item => item.hidden);
  if (!(group instanceof HTMLDetailsElement)) return;
  if (filtering) {
    group.dataset.wasOpen ??= String(group.open);
    group.open = true;
  } else if ('wasOpen' in group.dataset) {
    group.open = group.dataset.wasOpen === 'true';
    delete group.dataset.wasOpen;
  }
}

function updateCategoryCounts() {
  for (const counter of all('[data-search-count]')) {
    const id = counter.dataset.searchCount ?? '';
    const group = document.getElementById(id);
    if (!group) continue;
    const shown = all('[data-search-item]', group).filter(item => !item.hidden).length;
    if ('label' in counter) counter.label = String(shown);
    else counter.textContent = String(shown);
    for (const link of all(`[data-search-group-link="${CSS.escape(id)}"]`)) link.hidden = shown === 0;
  }
}

function resultMessage(targets: HTMLElement[], query: string, unit: 'component' | 'page'): string {
  const count = (items: HTMLElement[]) => new Set(items.map(item => item.dataset.searchItem)).size;
  const total = count(targets);
  if (!query) return `${total} ${unit}${total === 1 ? '' : 's'}`;
  const matches = count(targets.filter(item => !item.hidden));
  if (matches === 0) return `No ${unit}s found. Try fewer words or clear the filter.`;
  return `${matches} of ${total} match "${query}"`;
}

function bindFilter(input: HTMLInputElement, haystacks: ReadonlyMap<string, string>) {
  const scopes = (input.dataset.search ?? '').split(',').map(scope => scope.trim()).filter(Boolean);
  if (scopes.length === 0) return;
  const selector = (attr: string) => scopes.map(scope => `[${attr}][data-search-scope="${CSS.escape(scope)}"]`).join(', ');
  const targets = all(selector('data-search-item'));
  const groups = all(selector('data-search-group'));
  const status = document.querySelector(`[data-search-status="${CSS.escape(scopes[0])}"]`);
  const unit = input.dataset.searchUnit === 'page' ? 'page' : 'component';
  const clear = input.parentElement?.querySelector<HTMLElement>('[data-clear-filter]');

  const run = () => {
    const query = String(input.value ?? '').trim();
    const terms = searchTerms(query);
    if (clear) clear.hidden = terms.length === 0;
    for (const target of targets) {
      const hay = haystacks.get(target.dataset.searchItem ?? '') ?? '';
      target.hidden = !terms.every(term => hay.includes(term));
    }
    for (const group of groups) showMatchingGroup(group, terms.length > 0);
    updateCategoryCounts();
    if (status) status.textContent = resultMessage(targets, query, unit);
  };

  clear?.addEventListener('aui-button-activated', () => {
    input.value = '';
    run();
    input.focus();
  });
  for (const event of ['input', 'search', 'aui-input-changed']) input.addEventListener(event, run);
  if (input.localName.includes('-')) {
    void customElements.whenDefined(input.localName).then(async () => {
      if (input instanceof ReactiveElement) await input.updateComplete;
      run();
    });
  }
  run();
}

export function initSearch() {
  const index = document.getElementById('docs-index-data');
  if (!index) return;
  const haystacks = new Map<string, string>();
  try {
    for (const item of JSON.parse(index.textContent ?? '[]')) {
      haystacks.set(item.name, searchText(item.name, item.tagName, item.description, item.keywords));
    }
  } catch {
    return;
  }
  for (const input of all<HTMLInputElement>('[data-search]')) bindFilter(input, haystacks);
}
