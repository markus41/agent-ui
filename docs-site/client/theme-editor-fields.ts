import { esc } from '../lib/html.mts';
import { groups, isCssColor, pickerValue, shadowColor, shadowParts, type CssColor } from './theme-colors.ts';

type Field = {
  key: string;
  token: string;
  label: string;
  read: (computed: CSSStyleDeclaration) => string;
};

function fieldsFor({ tokens }: (typeof groups)[number]): Field[] {
  return tokens.flatMap((token) => {
    const name = token.name;
    const read = (computed: CSSStyleDeclaration) => computed.getPropertyValue(name).trim();
    if (token.kind === 'color') return [{ key: name, token: name, label: name, read }];
    return Array.from({ length: token.layers }, (_, layer) => ({
      key: `${name}:${layer}`,
      token: name,
      label: token.layers === 1 ? name : `${name} · layer ${layer + 1}`,
      read: (computed: CSSStyleDeclaration) => shadowColor(shadowParts(read(computed))[layer]),
    }));
  });
}

export const fieldsByGroup = groups.map((group) => ({ title: group.title, fields: fieldsFor(group) }));
export const fieldKeys = new Set(fieldsByGroup.flatMap(({ fields }) => fields.map(({ key }) => key)));

function fieldMarkup(field: Field) {
  const id = `theme-value-${esc(field.key.replace(':', '-'))}`;
  return `<div class="theme-editor-field" data-theme-color-field>
    <code title="${esc(field.token)}">${esc(field.label)}</code>
    <span class="theme-editor-swatch">
      <input type="color" aria-label="Pick ${esc(field.label)}" data-theme-swatch>
    </span>
    <input id="${id}" type="text" aria-label="${esc(field.label)} CSS color" aria-describedby="${id}-error" data-theme-value spellcheck="false" autocomplete="off" maxlength="256">
    <span class="theme-editor-error" id="${id}-error" hidden>Enter a CSS color, such as #3275af or rgb(30 50 70 / 50%).</span>
  </div>`;
}

function groupMarkup({ title, fields }: (typeof fieldsByGroup)[number], index: number) {
  return `<details ${index === 0 ? 'open' : ''}>
    <summary><span>${esc(title)}</span><span class="theme-editor-group-count">${fields.length}</span></summary>
    <div class="theme-editor-fields">${fields.map(fieldMarkup).join('')}</div>
  </details>`;
}

type ColorReader = (value: string) => { hex: string; alpha: number };
type ColorWriter = (key: string, value: CssColor) => void;

function mountField({ row, field, readColor, writeColor }: {
  row: HTMLElement;
  field: Field;
  readColor: ColorReader;
  writeColor: ColorWriter;
}) {
  const swatch = row.querySelector<HTMLInputElement>('[data-theme-swatch]');
  const input = row.querySelector<HTMLInputElement>('[data-theme-value]');
  const error = row.querySelector<HTMLElement>('.theme-editor-error');
  if (!swatch || !input || !error) return () => {};

  let current = '';
  let draft = false;
  const showError = (invalid: boolean) => {
    if (invalid) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    error.hidden = !invalid;
  };

  input.addEventListener('input', () => {
    const value = input.value.trim();
    draft = true;
    if (!isCssColor(value)) return;
    showError(false);
    writeColor(field.key, value);
  });
  input.addEventListener('blur', () => {
    draft = false;
    showError(!isCssColor(input.value.trim()));
  });
  swatch.addEventListener('input', () => {
    const value = pickerValue(swatch.value, readColor(current).alpha);
    if (!isCssColor(value)) return;
    draft = false;
    showError(false);
    writeColor(field.key, value);
  });

  return (computed: CSSStyleDeclaration, force: boolean) => {
    const value = field.read(computed);
    if (value !== current || force) {
      current = value;
      swatch.value = readColor(value).hex;
      row.style.setProperty('--theme-editor-sample', value);
    }
    if (draft && !force) return;
    if (input.value === value && !force) return;
    input.value = value;
    draft = false;
    showError(false);
  };
}

export function mountFields(host: HTMLElement, readColor: ColorReader, writeColor: ColorWriter) {
  host.innerHTML = fieldsByGroup.map(groupMarkup).join('');
  const fields = fieldsByGroup.flatMap((group) => group.fields);
  const rows = [...host.querySelectorAll<HTMLElement>('[data-theme-color-field]')];
  const update = rows.map((row, index) => mountField({ row, field: fields[index], readColor, writeColor }));
  return (computed: CSSStyleDeclaration, force: boolean) => {
    update.forEach((refresh) => refresh(computed, force));
  };
}
