import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './record-header.js';
import { RecordHeaderEntry, type RecordHeader } from './record-header.js';
import styles from './record-header.css?inline';

async function mount(props: Partial<RecordHeader> = {}): Promise<RecordHeader> {
  const el = document.createElement('aui-record-header') as RecordHeader;
  Object.assign(el, { label: 'Selected file', title: 'Northwind service agreement', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

/**
 * The declarations of one top-level rule in the authored stylesheet.
 *
 * Read from the CSS SOURCE rather than from a `<style>` in the shadow root:
 * Lit puts its styles in `adoptedStyleSheets` wherever the environment
 * supports them, so a test that queried `<style>` would silently find nothing
 * and every assertion below would pass over an empty string. This stylesheet
 * is flat — no nesting, no at-rules — so splitting on braces is exact.
 */
const CSS = styles.replace(/\/\*[\s\S]*?\*\//g, '');

function ruleBody(selector: string): string {
  for (const block of CSS.split('}')) {
    const [head, body] = block.split('{');
    if (head === undefined || body === undefined) continue;
    if (
      head
        .split(',')
        .map((part) => part.trim())
        .includes(selector)
    ) {
      return body;
    }
  }
  return '';
}

describe('RecordHeader element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders label, title, meta and status together', async () => {
    const el = await mount({ meta: 'From Priya Raman', statusLabel: 'Ready to file' });
    expect(el.shadowRoot?.querySelector('.label')?.textContent).toBe('Selected file');
    expect(el.shadowRoot?.querySelector('.title')?.textContent).toBe('Northwind service agreement');
    expect(el.shadowRoot?.querySelector('.meta')?.textContent).toBe('From Priya Raman');
    expect(el.shadowRoot?.querySelector('.status')?.textContent).toBe('Ready to file');
  });

  it('gives the root an accessible name so multiple instances are distinguishable', async () => {
    const withLabel = await mount();
    expect(withLabel.shadowRoot?.querySelector('header.root')?.getAttribute('aria-label')).toBe(
      'Selected file: Northwind service agreement',
    );

    const withoutLabel = await mount({ label: '' });
    expect(withoutLabel.shadowRoot?.querySelector('header.root')?.getAttribute('aria-label')).toBe(
      'Northwind service agreement',
    );
  });

  it('renders the leading mark accessibly with and without an expansion label', async () => {
    const withLabel = await mount({ leading: 'DOC', leadingLabel: 'Document' });
    expect(withLabel.shadowRoot?.querySelector('.leading-mark')?.getAttribute('aria-hidden')).toBe('true');
    expect(withLabel.shadowRoot?.querySelector('.leading-full')?.textContent).toBe('Document');

    const withoutLabel = await mount({ leading: 'DOC' });
    expect(withoutLabel.shadowRoot?.querySelector('.leading-mark')?.hasAttribute('aria-hidden')).toBe(false);
  });

  it('draws the trailing action only when actionLabel is set, and reports exactly one activation per click', async () => {
    const withoutAction = await mount();
    expect(withoutAction.shadowRoot?.querySelector('button.action')).toBeNull();

    const withAction = await mount({ actionLabel: 'Open in SharePoint' });
    const events: unknown[] = [];
    withAction.addEventListener('aui-record-header-action', (event) => events.push((event as CustomEvent).detail));
    const button = withAction.shadowRoot?.querySelector<HTMLButtonElement>('button.action');
    expect(button?.textContent?.trim()).toBe('Open in SharePoint');
    button?.click();
    expect(events).toEqual([{ title: 'Northwind service agreement' }]);
  });

  it('uses a real disabled button and suppresses click, Enter and Space activation', async () => {
    const el = await mount({ actionLabel: 'Open in SharePoint', actionDisabled: true });
    const events: unknown[] = [];
    el.addEventListener('aui-record-header-action', (event) =>
      events.push((event as CustomEvent).detail),
    );
    const button = el.shadowRoot?.querySelector<HTMLButtonElement>('button.action');

    expect(el.hasAttribute('action-disabled')).toBe(true);
    expect(button?.disabled).toBe(true);
    button?.click();
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    for (const key of ['Enter', ' ']) {
      button?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      button?.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    }
    expect(events).toEqual([]);
  });

  it('preserves the span by default and renders only the requested h2 or h3 semantic level', async () => {
    const defaultHeader = await mount();
    const levelTwo = await mount({ headingLevel: '2' });
    const levelThree = await mount({ headingLevel: '3' });

    expect(defaultHeader.shadowRoot?.querySelector('.title')?.tagName).toBe('SPAN');
    expect(defaultHeader.shadowRoot?.querySelector('.title')?.hasAttribute('tabindex')).toBe(false);
    expect(levelTwo.shadowRoot?.querySelector('.title')?.tagName).toBe('H2');
    expect(levelThree.shadowRoot?.querySelector('.title')?.tagName).toBe('H3');
    expect(levelTwo.getAttribute('heading-level')).toBe('2');
    expect(levelThree.getAttribute('heading-level')).toBe('3');
  });

  it('falls back to the original span for an unrecognised heading level', async () => {
    const el = await mount({ headingLevel: '4' as RecordHeader['headingLevel'] });
    expect(el.shadowRoot?.querySelector('.title')?.tagName).toBe('SPAN');
  });

  it('delegates host focus to the rendered heading without changing default host focus', async () => {
    const semantic = await mount({ headingLevel: '3' });
    semantic.focus({ preventScroll: true });
    expect(semantic.shadowRoot?.activeElement).toBe(semantic.shadowRoot?.querySelector('h3.title'));

    const original = await mount();
    original.focus();
    expect(original.shadowRoot?.activeElement).toBeNull();
  });

  it('treats a claimed-ready but blank title as an error, not a silent blank header', async () => {
    const el = await mount({ title: '' });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('renders the designed loading/empty/offline states via the shared state block', async () => {
    for (const state of ['loading', 'empty', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
    }
  });

  it('draws the leading-tile skeleton while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelectorAll('.sk-line')).toHaveLength(3);
    expect(el.shadowRoot?.querySelectorAll('.sk-circle')).toHaveLength(1);
  });

  it('keeps the record on screen under offline, with the stale marker beside it', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.title')?.textContent?.trim()).toBe(
      'Northwind service agreement',
    );
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('keeps the record on screen under streaming, with the live indicator beside it', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.title')?.textContent?.trim()).toBe(
      'Northwind service agreement',
    );
    expect(el.shadowRoot?.querySelectorAll('.state-dots i')).toHaveLength(3);
  });

  it('keeps the header under the notice while arriving, so the box is the header\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): an unreachable spacer while loading, readable while streaming.
    const loading = await mount({ state: 'loading' });
    const spacer = loading.shadowRoot?.querySelector('.root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved .root')).not.toBeNull();
    expect(streaming.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
  });

  it('marks the trailing action busy and drops a press while streaming', async () => {
    const el = await mount({ actionLabel: 'Open in SharePoint', state: 'streaming' });
    const action = el.shadowRoot?.querySelector<HTMLButtonElement>('button.action');
    expect(action?.getAttribute('aria-busy')).toBe('true');
    expect(action?.disabled).toBe(false);
    const events: unknown[] = [];
    el.addEventListener('aui-record-header-action', (event) => events.push((event as CustomEvent).detail));
    action?.click();
    expect(events).toEqual([]);
  });

  it('sets the title font-family from --aui-font-display, not the body sans token', () => {
    expect(ruleBody('.title')).toContain('--aui-font-display');
    expect(ruleBody('.title')).not.toContain('--aui-font-sans');
  });
});

describe('RecordHeader catalog entry', () => {
  it('declares every surface state and describes every prop', () => {
    for (const state of REQUIRED_STATES) expect(RecordHeaderEntry.states[state]).toBeDefined();
    for (const schema of Object.values(RecordHeaderEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('exposes the ActionActivated event and a complete preview without projection', () => {
    expect(RecordHeaderEntry.acceptsChildren).toBe(false);
    expect(Object.keys(RecordHeaderEntry.events)).toEqual(['ActionActivated']);
    // Checks every optional field the preview is supposed to demonstrate,
    // not just `title` — a payload accidentally trimmed to {title, state}
    // would still pass a title-only truthiness check.
    const preview = RecordHeaderEntry.preview?.props as Record<string, unknown> | undefined;
    for (const field of [
      'label',
      'title',
      'leading',
      'leadingLabel',
      'meta',
      'statusLabel',
      'actionLabel',
      'headingLevel',
    ]) {
      expect(preview?.[field], `preview.${field}`).toBeTruthy();
    }
    expect(preview?.actionDisabled).toBe(false);
  });

  it('declares no personalization axis', () => {
    expect(RecordHeaderEntry.personalization).toBeNull();
  });

  it('keeps the optional consumer contracts optional and closes heading levels to supported values', () => {
    const base = { title: 'Northwind', state: 'ready' as const };
    expect(RecordHeaderEntry.props.safeParse(base).success).toBe(true);
    expect(RecordHeaderEntry.props.shape.label?.isOptional()).toBe(true);
    expect(
      RecordHeaderEntry.props.safeParse({
        ...base,
        actionLabel: 'Open',
        actionDisabled: true,
        headingLevel: '2',
      }).success,
    ).toBe(true);
    expect(RecordHeaderEntry.props.safeParse({ ...base, headingLevel: '4' }).success).toBe(false);
  });
});
