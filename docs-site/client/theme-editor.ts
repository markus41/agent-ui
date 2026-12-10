import { esc } from '../lib/html.mts';
import { createColorReader, groups, isCssColor, paintShadow, shadowParts, type CssColor } from './theme-colors.ts';
import { fieldKeys, mountFields } from './theme-editor-fields.ts';
import { presetTokens, THEME_PRESETS } from './theme-presets.ts';

type Preset = (typeof THEME_PRESETS)[number];
type Preference = { preset: Preset | undefined; edits: Map<string, CssColor> };

const PREF_KEY = 'aui-docs-theme-colors';
const tokens = groups.flatMap(({ tokens }) => tokens);
const HC_TOKENS = new Set(['--aui-line-subtle', '--aui-line-strong', '--aui-focus-ring']);
const palettes = new Map<Preset, ReturnType<typeof presetTokens>>();

function paletteFor(preset: Preset) {
  const cached = palettes.get(preset);
  if (cached) return cached;
  const palette = presetTokens(preset);
  palettes.set(preset, palette);
  return palette;
}

function decodePreference(raw: string | null): Preference {
  const edits = new Map<string, CssColor>();
  const empty = { preset: undefined, edits };
  try {
    const parsed: unknown = JSON.parse(raw ?? 'null');
    if (!parsed || typeof parsed !== 'object') return empty;
    const preset = 'preset' in parsed ? THEME_PRESETS.find(({ name }) => name === parsed.preset) : undefined;
    if (!('edits' in parsed) || !parsed.edits || typeof parsed.edits !== 'object') return { preset, edits };
    for (const [key, value] of Object.entries(parsed.edits)) {
      if (fieldKeys.has(key) && isCssColor(value)) edits.set(key, value);
    }
    return { preset, edits };
  } catch {
    return empty;
  }
}

function presetMarkup({ name, base, raised, accent }: Preset, index: number) {
  return `<button class="theme-editor-preset" type="button" data-theme-preset="${index}" aria-pressed="false">
    <span class="theme-editor-chips" aria-hidden="true" style="--preset-base:${base};--preset-raised:${raised};--preset-accent:${accent}"><i></i><i></i><i></i></span>
    <span>${esc(name)}</span>
  </button>`;
}

function themeCss(root: HTMLElement) {
  const computed = getComputedStyle(root);
  const declarations = tokens.map(({ name }) => `  ${name}: ${computed.getPropertyValue(name).trim()};`).join('\n');
  return `/* Load after @ahling_dev/agent-ui-tokens/root.css. */\n:root {\n  color-scheme: ${computed.colorScheme};\n${declarations}\n}`;
}

type EditorOptions = {
  refresh: () => void;
  read: (key: string) => string | null;
  save: (key: string, value: string) => void;
};

function applyShadows(root: HTMLElement, edits: ReadonlyMap<string, CssColor>, apply: (name: string, value: string) => void) {
  if (![...edits.keys()].some((key) => key.includes(':'))) return;
  const computed = getComputedStyle(root);
  for (const token of tokens) {
    if (token.kind !== 'shadow') continue;
    const name = token.name;
    if (!Array.from({ length: token.layers }, (_, index) => edits.has(`${name}:${index}`)).some(Boolean)) continue;
    const layers = shadowParts(computed.getPropertyValue(name));
    apply(name, paintShadow(layers, edits, name));
  }
}

export function initThemeEditor({ refresh, read, save }: EditorOptions) {
  const panel = document.querySelector<HTMLElement>('#docs-theme-editor');
  const trigger = document.querySelector<HTMLButtonElement>('.theme-editor-trigger');
  if (!panel || !trigger || typeof panel.showPopover !== 'function') return;

  const root = document.documentElement;
  const preference = decodePreference(read(PREF_KEY));
  const applied = new Set<string>();
  const highContrast = window.matchMedia?.('(forced-colors: active)');
  const view = initEditorView({ panel, trigger, preference, update });
  function update(force = false) {
    save(PREF_KEY, JSON.stringify({ preset: preference.preset?.name, edits: Object.fromEntries(preference.edits) }));
    refresh();
    if (force) view.refresh(true);
  }

  function applyValue(name: string, value: string) {
    if (highContrast?.matches && HC_TOKENS.has(name)) return;
    root.style.setProperty(name, value);
    applied.add(name);
  }

  function apply() {
    for (const name of applied) root.style.removeProperty(name);
    applied.clear();
    if (preference.preset) {
      for (const [name, value] of Object.entries(paletteFor(preference.preset))) applyValue(name, value);
    }
    for (const [name, value] of preference.edits) {
      if (!name.includes(':')) applyValue(name, value);
    }
    applyShadows(root, preference.edits, applyValue);
    view.refresh();
  }

  highContrast?.addEventListener('change', refresh);
  return {
    apply,
    get appearance() { return preference.preset?.scheme; },
    clearPreset() {
      if (!preference.preset) return;
      preference.preset = undefined;
      save(PREF_KEY, JSON.stringify({ edits: Object.fromEntries(preference.edits) }));
    },
  };
}

type ViewOptions = {
  panel: HTMLElement;
  trigger: HTMLButtonElement;
  preference: Preference;
  update: (force?: boolean) => void;
};

function initEditorView({ panel, trigger, preference, update }: ViewOptions) {
  const presets = panel.querySelector<HTMLElement>('[data-theme-presets]');
  const fields = panel.querySelector<HTMLElement>('[data-theme-token-groups]');
  const status = panel.querySelector<HTMLElement>('[data-theme-editor-status]');
  const reset = panel.querySelector<HTMLButtonElement>('[data-theme-restore]');
  const copy = panel.querySelector<HTMLButtonElement>('[data-theme-copy]');
  const css = panel.querySelector<HTMLTextAreaElement>('#theme-editor-css');
  const exportBox = panel.querySelector<HTMLElement>('[data-theme-export]');
  if (!presets || !fields || !status || !reset || !copy || !css || !exportBox) return { refresh() {} };

  const root = document.documentElement;
  const setStatus = (message: string) => {
    if (status.textContent !== message) status.textContent = message;
  };
  const choosePreset = (preset: Preset) => {
    preference.preset = preference.preset === preset ? undefined : preset;
    update(true);
  };
  const writeColor = (key: string, value: CssColor) => {
    preference.edits.set(key, value);
    update();
  };
  const syncChrome = () => {
    const scheme = root.dataset.theme === 'light' ? 'light' : 'dark';
    for (const element of [trigger, panel]) element.dataset.theme = scheme;
    trigger.classList.toggle('has-preset', Boolean(preference.preset));
  };
  const refreshStatus = () => {
    const count = preference.edits.size;
    const basis = preference.preset?.name ?? 'Built-in theme';
    setStatus(count ? `${basis} · ${count} ${count === 1 ? 'edit' : 'edits'}` : basis);
  };

  let updateFields: ReturnType<typeof mountFields> | undefined;
  let presetButtons: HTMLButtonElement[] = [];
  const refresh = (force = false) => {
    syncChrome();
    if (!updateFields) return;
    presetButtons.forEach((button, index) => {
      button.setAttribute('aria-pressed', String(THEME_PRESETS[index] === preference.preset));
    });
    // beforetoggle runs before :popover-open takes effect, so a forced refresh
    // also services the first paint.
    if (force || panel.matches(':popover-open')) updateFields(getComputedStyle(root), force);
    if (!exportBox.hidden) css.value = themeCss(root);
    refreshStatus();
  };

  panel.addEventListener('beforetoggle', (event) => {
    trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
    if (event.newState !== 'open') return;
    if (!updateFields) {
      presets.innerHTML = THEME_PRESETS.map(presetMarkup).join('');
      presetButtons = [...presets.querySelectorAll<HTMLButtonElement>('button')];
      presetButtons.forEach((button, index) => {
        button.addEventListener('click', () => choosePreset(THEME_PRESETS[index]));
      });
      updateFields = mountFields(fields, createColorReader(), writeColor);
    }
    refresh(true);
  });
  reset.addEventListener('click', () => {
    preference.edits.clear();
    update(true);
    setStatus('Theme colors restored.');
  });
  copy.addEventListener('click', async () => {
    const value = themeCss(root);
    try {
      await navigator.clipboard.writeText(value);
      setStatus('Theme CSS copied.');
    } catch {
      exportBox.hidden = false;
      css.value = themeCss(root);
      css.focus();
      css.select();
      setStatus('CSS selected. Copy it manually.');
    }
  });
  panel.querySelector('.theme-editor-close')?.addEventListener('click', () => trigger.focus());

  panel.hidden = false;
  trigger.hidden = false;
  return { refresh };
}
