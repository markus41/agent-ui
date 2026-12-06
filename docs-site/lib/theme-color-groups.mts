import { cssParts } from './css-parts.mts';

type ContractGroup = {
  title: string;
  tokens: readonly { name: string; value: string; kind: string }[];
};

type EditableToken =
  | { name: string; kind: 'color' }
  | { name: string; kind: 'shadow'; layers: number };

export type ThemeColorGroup = {
  title: string;
  tokens: readonly EditableToken[];
};

export function themeColorGroups(groups: readonly ContractGroup[]): ThemeColorGroup[] {
  return groups.flatMap(({ title, tokens }) => {
    const editable = tokens.flatMap<EditableToken>(({ name, value, kind }) => {
      if (kind === 'color') return [{ name, kind }];
      if (/^--aui-(shadow-|elevation-)/.test(name)) {
        return [{ name, kind: 'shadow', layers: cssParts(value, ',').length }];
      }
      return [];
    });
    return editable.length ? [{ title, tokens: editable }] : [];
  });
}
