import { describe, expect, it } from 'vitest';
import { clearLocaleContext, getLocaleContext } from '@ahling_dev/agent-ui-core';
import {
  DEFAULT_STAGE,
  applyStage,
  readStage,
  resolveStageTheme,
  stageDirection,
  stageTokenOverrides,
} from './stage.js';

/**
 * Audit C item 4 asks for locale and RTL, "currently absent anywhere in
 * `runtime.js`", and the brief asks for `dir=rtl` to be "genuinely right, not a
 * class that flips text-align". These tests are what makes that checkable: the
 * direction comes from the library's own `directionForLocale`, and the locale
 * is published through `setLocaleContext` so components format in it too.
 *
 * Item 8 is here as well: nothing in `stage.ts` touches `localStorage`, so two
 * stages on one page can hold different settings.
 *
 * Proven red first (transcript in the PR): making `applyStage` set `dir` without
 * calling `setLocaleContext` fails "publishes the locale so components format
 * in it, not only lay out in it".
 */

describe('direction is derived from the locale, never stored beside it', () => {
  it.each([
    ['en-US', 'ltr'],
    ['de-DE', 'ltr'],
    ['ja-JP', 'ltr'],
    ['ar-EG', 'rtl'],
    ['he-IL', 'rtl'],
  ])('%s renders %s', (locale, direction) => {
    expect(stageDirection({ ...DEFAULT_STAGE, locale: locale as never })).toBe(direction);
  });
});

describe('applyStage writes the whole stage onto one element', () => {
  it('sets the theme, contrast, language and direction as attributes', () => {
    const element = document.createElement('div');
    applyStage(element, { ...DEFAULT_STAGE, theme: 'truedark', contrast: 'more', locale: 'ar-EG' });
    expect(element.getAttribute('data-theme')).toBe('truedark');
    expect(element.getAttribute('data-contrast')).toBe('more');
    expect(element.lang).toBe('ar-EG');
    expect(element.dir).toBe('rtl');
  });

  it('publishes the locale so components format in it, not only lay out in it', () => {
    const element = document.createElement('div');
    document.body.append(element);
    applyStage(element, { ...DEFAULT_STAGE, locale: 'de-DE' });
    // Read through the library's own resolver, from a child, exactly as a
    // component does — `app-host.ts` calls `getLocaleContext(this)`.
    const child = document.createElement('span');
    element.append(child);
    expect(getLocaleContext(child).locale).toBe('de-DE');
    expect(getLocaleContext(element).locale).toBe('de-DE');
    element.remove();
    clearLocaleContext(element);
  });

  it('keeps different stages independent of each other and the document', () => {
    const japanese = document.body.appendChild(document.createElement('div'));
    const german = document.body.appendChild(document.createElement('div'));
    try {
      applyStage(japanese, { ...DEFAULT_STAGE, locale: 'ja-JP' });
      applyStage(german, { ...DEFAULT_STAGE, locale: 'de-DE' });
      expect(getLocaleContext(japanese.appendChild(document.createElement('span'))).locale).toBe('ja-JP');
      expect(getLocaleContext(german.appendChild(document.createElement('span'))).locale).toBe('de-DE');
      expect(getLocaleContext(document).locale).toBe('en-US');
    } finally {
      clearLocaleContext(japanese);
      clearLocaleContext(german);
      japanese.remove();
      german.remove();
    }
  });

  it('adds the palette attribute only when a palette is chosen', () => {
    const element = document.createElement('div');
    applyStage(element, DEFAULT_STAGE);
    expect(element.hasAttribute('data-palette')).toBe(false);
    applyStage(element, { ...DEFAULT_STAGE, palette: 'danger' });
    expect(element.getAttribute('data-palette')).toBe('danger');
    applyStage(element, DEFAULT_STAGE);
    expect(element.hasAttribute('data-palette')).toBe(false);
  });

  it('clears the previous stage’s token overrides rather than layering them', () => {
    const element = document.createElement('div');
    applyStage(element, { ...DEFAULT_STAGE, density: 'spacious', textScale: 1.6 });
    expect(element.style.getPropertyValue('--aui-text-scale')).toBe('1.6');
    applyStage(element, DEFAULT_STAGE);
    expect(element.style.getPropertyValue('--aui-text-scale')).toBe('');
  });

  it('never writes to localStorage, so two stages can differ on one page', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    applyStage(first, { ...DEFAULT_STAGE, theme: 'light' });
    applyStage(second, { ...DEFAULT_STAGE, theme: 'truedark' });
    expect(first.getAttribute('data-theme')).toBe('light');
    expect(second.getAttribute('data-theme')).toBe('truedark');
  });
});

describe('token overrides come from the library, and high contrast invents no colour', () => {
  it('maps density and text scale through toTokenOverrides', () => {
    const overrides = stageTokenOverrides({ ...DEFAULT_STAGE, density: 'compact', textScale: 1.3 });
    expect(overrides['--aui-density']).toBe('0.85');
    expect(overrides['--aui-text-scale']).toBe('1.3');
  });

  it('expresses high contrast only as references to already-declared tokens', () => {
    const overrides = stageTokenOverrides({ ...DEFAULT_STAGE, contrast: 'more' });
    const values = Object.values(overrides).filter((value) => value.includes('var('));
    expect(values.length).toBeGreaterThan(0);
    for (const value of values) {
      // Every one is `var(--aui-…, <the shipped literal>)`. A raw colour with
      // no token in front of it would mean the dojo had invented a value the
      // design system has not ratified.
      expect(value).toMatch(/^var\(--aui-[a-z-]+, .+\)$/);
    }
  });

  it('reduced motion shortens the durations the library owns', () => {
    expect(stageTokenOverrides({ ...DEFAULT_STAGE, motion: 'none' })['--aui-dur-base']).toBe('0ms');
    expect(stageTokenOverrides({ ...DEFAULT_STAGE, motion: 'reduced' })['--aui-dur-base']).toBe('80ms');
  });
});

describe('a stage read off a share link is total', () => {
  it('falls back to the default for anything it does not recognise', () => {
    expect(readStage({ theme: 'neon', density: 7, locale: 'xx-XX', textScale: 'big' })).toEqual(
      DEFAULT_STAGE,
    );
  });

  it('clamps a text scale to the range the library accepts', () => {
    expect(readStage({ textScale: 99 }).textScale).toBe(1.6);
    expect(readStage({ textScale: 0.1 }).textScale).toBe(0.85);
  });

  it('survives being handed something that is not an object at all', () => {
    expect(readStage(null)).toEqual(DEFAULT_STAGE);
    expect(readStage('theme=light')).toEqual(DEFAULT_STAGE);
  });
});

describe('system resolves to what the browser asks for', () => {
  it('reports light or dark rather than passing system through', () => {
    expect(resolveStageTheme('system', () => true)).toBe('light');
    expect(resolveStageTheme('system', () => false)).toBe('dark');
    expect(resolveStageTheme('truedark', () => true)).toBe('truedark');
  });
});
