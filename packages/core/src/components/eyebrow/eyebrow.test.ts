import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './eyebrow.js';
import { EyebrowEntry, type Eyebrow } from './eyebrow.js';
import styles from './eyebrow.css?inline';

async function mount(props: Partial<Eyebrow> = {}): Promise<Eyebrow> {
  const el = document.createElement('aui-eyebrow') as Eyebrow;
  Object.assign(el, { text: 'Selected file', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('Eyebrow element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders its words as a single line', async () => {
    const el = await mount({ text: '  Selected file  ' });
    expect(el.shadowRoot?.querySelector('p.root')?.textContent).toBe('Selected file');
  });

  it('lets its words establish their own bidi direction', async () => {
    const el = await mount({ text: 'الملف المحدد' });
    expect(el.shadowRoot?.querySelector('p.root')?.getAttribute('dir')).toBe('auto');
  });

  it('reflects the original treatment as the default and compact-accent only when requested', async () => {
    const original = await mount();
    const compact = await mount({ variant: 'compact-accent' });

    expect(original.getAttribute('variant')).toBe('default');
    expect(compact.getAttribute('variant')).toBe('compact-accent');
  });

  it('keeps both visual ranks on their semantic token contracts', () => {
    expect(styles).toContain('color: var(--aui-text-soft, #b9c5d2)');
    expect(styles).toContain('font-size: var(--aui-fs-caption, 14px)');
    // The default rank's tracking is now the token too. It hard-coded 0.08em
    // while --aui-tracking-wide holds exactly that value -- the component
    // named after the token family did not consume it. Asserting the token
    // rather than the literal is what makes this test notice a future retune
    // of the rung instead of sleeping through it.
    expect(styles).toContain('letter-spacing: var(--aui-tracking-wide, 0.08em)');
    expect(styles).toContain(
      ":host([variant='compact-accent']) .root { color: var(--aui-color-primary-text, light-dark(#0d6f6a, #3dd6d0)); font-size: var(--aui-fs-eyebrow, calc(clamp(10px, 0.12vw + 8.6px, 11.5px) * var(--aui-text-scale, 1))); font-weight: var(--aui-weight-eyebrow, 800); letter-spacing: var(--aui-tracking-eyebrow, 0.16em); line-height: var(--aui-leading-tight, 1.2);",
    );
  });

  it('documents the product-token bridge on the themed owner and consumes every mapped token', () => {
    const cascadeDoc = resolve(process.cwd(), 'docs/tokens/cascade.md');
    const documentedBridge = readFileSync(cascadeDoc, 'utf8').match(
      /## The boundary element[\s\S]*?```css\r?\n([\s\S]*?)\r?\n```/,
    )?.[1];
    const expectedBridge = {
      '--aui-color-primary-text': '--app-accent-text-legible',
      '--aui-fs-eyebrow': '--fs-eyebrow',
      '--aui-weight-eyebrow': '--eyebrow-weight',
      '--aui-tracking-eyebrow': '--eyebrow-tracking',
    } as const;

    expect(documentedBridge).toMatch(/^\.aui-ui-root \{/);
    expect(documentedBridge).not.toContain(':root');
    for (const [frameworkToken, productToken] of Object.entries(expectedBridge)) {
      expect(documentedBridge).toContain(`  ${frameworkToken}: var(${productToken});`);
      expect(styles).toContain(`var(${frameworkToken},`);
    }
    expect(styles).not.toMatch(/margin-(?:block|inline)|margin-bottom/);
  });

  it('treats a claimed-ready but blank text as an error, not a silent empty line', async () => {
    const el = await mount({ text: '' });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('rejects malformed text and variants instead of throwing or rendering an unstyled line', async () => {
    for (const props of [
      { text: 'x'.repeat(161) },
      { text: null as unknown as string },
      { variant: 'loud' as Eyebrow['variant'] },
    ]) {
      const el = await mount(props);
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    }
  });

  it('contains one-line overflow and remains legible in forced colors', () => {
    expect(styles).toContain('max-inline-size: 100%');
    expect(styles).toContain('text-overflow: ellipsis');
    expect(styles).toContain('unicode-bidi: isolate');
    expect(styles).toContain('white-space: nowrap');
    expect(styles).toContain('@media (forced-colors: active)');
    expect(styles).toContain('color: CanvasText');
  });

  it('renders the designed loading/empty/offline states via the shared state block', async () => {
    for (const state of ['loading', 'empty', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
    }
  });

  it('draws a skeleton line while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-line')).not.toBeNull();
  });

  it('draws the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps the last known words visible, stale-marked, while offline', async () => {
    const el = await mount({ state: 'offline', text: 'Selected file' });
    expect(el.shadowRoot?.querySelector('p.root')?.textContent).toBe('Selected file');
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('is display-only and has no controls or side-effect events', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
    expect(EyebrowEntry.events).toEqual({});
  });
});

describe('Eyebrow catalog entry', () => {
  it('declares every surface state and describes every prop', () => {
    for (const state of REQUIRED_STATES) expect(EyebrowEntry.states[state]).toBeDefined();
    for (const schema of Object.values(EyebrowEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('declares no personalization axis', () => {
    expect(EyebrowEntry.personalization).toBeNull();
  });

  it('accepts only the two reflected variants and previews the compatibility rank', () => {
    const base = { text: 'Selected file', state: 'ready' as const };
    expect(EyebrowEntry.props.safeParse(base).success).toBe(true);
    expect(EyebrowEntry.props.safeParse({ ...base, variant: 'compact-accent' }).success).toBe(true);
    expect(EyebrowEntry.props.safeParse({ ...base, variant: 'loud' }).success).toBe(false);
    expect(EyebrowEntry.props.safeParse({ ...base, text: 'x'.repeat(161) }).success).toBe(false);
    expect(EyebrowEntry.preview?.props.variant).toBe('compact-accent');
  });
});
