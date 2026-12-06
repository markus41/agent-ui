type Entry = {
  readonly kind: 'Component' | 'Docs' | 'Example' | 'Program' | 'Reference';
  readonly title: string;
  readonly subtitle: string;
  readonly text: string;
  readonly href: string;
};

function records(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is Record<string, unknown> =>
    typeof row === 'object' && row !== null && !Array.isArray(row));
}

function relativePage(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]+(?:\/[\w-]+)*\.html$/u.test(value);
}

function embeddedComponents(): Entry[] {
  const data = document.getElementById('docs-index-data');
  const style = document.querySelector<HTMLLinkElement>('link[href$="assets/docs.css"]');
  const base = style?.getAttribute('href')?.replace(/assets\/docs\.css$/, '') ?? '';
  try {
    return records(JSON.parse(data?.textContent ?? '[]')).flatMap(row => {
      const { name, tagName, description, keywords, href, category } = row;
      if (typeof name !== 'string' || typeof tagName !== 'string' || !relativePage(href)) return [];
      return [{
        kind: 'Component', title: name, href: base + href, text: searchText(name, tagName, description, keywords),
        subtitle: typeof category === 'string' ? `${tagName} · ${category}` : tagName,
      }];
    });
  } catch {
    return [];
  }
}

function indexKind(section: unknown): Entry['kind'] {
  if (section === 'catalog') return 'Component';
  if (section === 'example') return 'Example';
  if (section === 'program') return 'Program';
  if (section === 'reference') return 'Reference';
  return 'Docs';
}

async function fetchIndex(root: string): Promise<Entry[]> {
  const response = await fetch(`${root}search-index.json`);
  if (!response.ok) return [];
  return records(await response.json()).flatMap(row => {
    const { section, title, href, summary, keywords } = row;
    if (typeof title !== 'string' || !relativePage(href)) return [];
    const headings = Array.isArray(row.headings) ? row.headings.filter(value => typeof value === 'string') : [];
    const text = searchText(title, ...headings, summary, keywords);
    return [{ title, kind: indexKind(section), subtitle: headings.slice(0, 4).join(' · '), text, href: root + href }];
  });
}

export function searchText(...fields: readonly unknown[]): string {
  return fields.filter(field => typeof field === 'string').join(' ').toLowerCase();
}

export function searchTerms(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
}

function rank(entries: readonly Entry[], query: string): readonly Entry[] {
  const terms = searchTerms(query);
  if (terms.length === 0) return entries.filter(entry => entry.kind === 'Component').slice(0, 12);
  return entries
    .flatMap(entry => {
      const title = entry.title.toLowerCase();
      if (!terms.every(term => entry.text.includes(term))) return [];
      const score = terms.reduce((total, term) => total + rankTerm(title, term), entry.kind === 'Component' ? 3 : 0);
      return [{ entry, score }];
    })
    .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title))
    .slice(0, 14)
    .map(hit => hit.entry);
}

function rankTerm(title: string, term: string): number {
  if (title === term) return 100;
  if (title.startsWith(term)) return 40;
  if (title.includes(term)) return 20;
  return 5;
}

function option(entry: Entry, index: number, select: () => void): HTMLLIElement {
  const item = document.createElement('li');
  item.id = `palette-option-${index}`;
  item.setAttribute('role', 'option');
  const link = document.createElement('a');
  link.href = entry.href;
  link.tabIndex = -1;
  appendText(link, 'palette-kind', entry.kind);
  appendText(link, 'palette-title', entry.title);
  appendText(link, 'palette-subtitle', entry.subtitle);
  item.append(link);
  item.addEventListener('pointermove', select);
  return item;
}

function appendText(target: HTMLElement, className: string, value: string) {
  if (!value) return;
  const span = document.createElement('span');
  span.className = className;
  span.textContent = value;
  target.append(span);
}

function wireShortcut(dialog: HTMLDialogElement, open: () => void, close: () => void) {
  document.addEventListener('keydown', event => {
    if (event.isComposing || event.defaultPrevented) return;
    if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (dialog.open) close();
      else open();
      return;
    }
    const fromField = event.composedPath().some(target =>
      target instanceof HTMLElement &&
      (target.matches('input, textarea, select, aui-text-input') || target.isContentEditable));
    if (event.key === '/' && !dialog.open && !fromField) {
      event.preventDefault();
      open();
    }
  });
}

export function initPalette() {
  if (/Mac|iPhone|iPad/u.test(navigator.platform)) {
    for (const hint of document.querySelectorAll('[data-search-shortcut]')) hint.textContent = '⌘K';
  }
  const dialog = document.querySelector<HTMLDialogElement>('dialog[data-palette]');
  const input = dialog?.querySelector<HTMLInputElement>('[data-palette-input]');
  const results = dialog?.querySelector<HTMLOListElement>('[data-palette-results]');
  const empty = dialog?.querySelector<HTMLElement>('[data-palette-empty]');
  if (!dialog || !input || !results || !empty || typeof dialog.showModal !== 'function') return;
  bindPalette({ dialog, input, results, empty });
}

function bindPalette({ dialog, input, results, empty }: {
  dialog: HTMLDialogElement;
  input: HTMLInputElement;
  results: HTMLOListElement;
  empty: HTMLElement;
}) {
  let entries = embeddedComponents();
  let current: readonly Entry[] = [];
  let loaded: Promise<void> | undefined;
  let active = 0;

  function select(index: number, scroll = false) {
    const next = results.children.item(index);
    if (!next) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    results.children.item(active)?.setAttribute('aria-selected', 'false');
    next.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', next.id);
    active = index;
    if (scroll) next.scrollIntoView({ block: 'nearest' });
  }

  function paint() {
    current = rank(entries, input.value);
    results.replaceChildren(...current.map((entry, index) =>
      option(entry, index, () => select(index))));
    empty.hidden = current.length > 0;
    input.setAttribute('aria-expanded', String(current.length > 0));
    select(0);
  }

  const load = () => fetchIndex(dialog.dataset.siteRoot ?? '').then(pages => {
    const embeddedTitles = new Set(entries.map(entry => entry.title));
    entries = [...entries, ...pages.filter(page => page.kind !== 'Component' || !embeddedTitles.has(page.title))];
    if (dialog.open) paint();
  }).catch(() => { loaded = undefined; });

  const open = () => {
    if (dialog.open) return;
    dialog.showModal();
    input.value = '';
    paint();
    input.focus();
    loaded ??= load();
  };
  const close = () => { if (dialog.open) dialog.close(); };

  for (const button of document.querySelectorAll('[data-palette-open]')) button.addEventListener('click', open);
  dialog.querySelector('[data-palette-close]')?.addEventListener('click', close);
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  input.addEventListener('input', paint);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      select(Math.max(0, Math.min(active + delta, current.length - 1)), true);
    }
    if (event.key === 'Enter' || event.key === 'Escape') event.preventDefault();
    if (event.key === 'Enter') results.children.item(active)?.querySelector('a')?.click();
    if (event.key === 'Escape') close();
  });
  wireShortcut(dialog, open, close);
}
