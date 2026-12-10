import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './artifact-preview.js';
import {
  ARTIFACT_PREVIEW_TEXT_LIMITS,
  ArtifactPreviewEntry,
  type ArtifactPreview,
} from './artifact-preview.js';

async function mount(props: Partial<ArtifactPreview> = {}): Promise<ArtifactPreview> {
  const el = document.createElement('aui-artifact-preview') as ArtifactPreview;
  Object.assign(el, { title: 'Quarterly review', description: 'Prepared for the account team.', artifactType: 'Presentation', sizeLabel: '2.4 MB', status: 'ready', downloadable: true, ...props });
  document.body.append(el); await el.updateComplete; return el;
}

describe('ArtifactPreview element', () => {
  beforeEach(() => { clearLocaleContext(document); document.body.innerHTML = ''; });

  it('localizes status, actions, metadata, and transient copy without changing host metadata', async () => {
    const el = await mount({ state: 'streaming', status: 'generating' });
    setLocaleContext(document, {
      locale: 'de-DE',
      messages: ({ id, defaultMessage }) => ({
        'artifactPreview.state.streaming.title': 'Artefakt in Arbeit',
        'artifactPreview.state.streaming.detail': 'Die Vorschau kann sich ändern.',
        'artifactPreview.status.generating': 'Wird erstellt',
        'artifactPreview.details': 'Artefaktdetails',
        'artifactPreview.open': 'Öffnen',
        'artifactPreview.download': 'Herunterladen',
      })[id] ?? defaultMessage,
    });
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('.status')?.textContent).toBe('Wird erstellt');
    expect(el.shadowRoot?.querySelector('.metadata')?.getAttribute('aria-label')).toBe('Artefaktdetails');
    expect([...el.shadowRoot!.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Öffnen', 'Herunterladen']);
    expect(el.shadowRoot?.querySelector('.notice .state-title')?.textContent).toBe('Artefakt in Arbeit');
    expect(el.shadowRoot?.querySelector('.notice .state-detail')?.textContent).toBe('Die Vorschau kann sich ändern.');
    expect(el.shadowRoot?.querySelector('.title')?.textContent).toBe('Quarterly review');
  });

  it('renders metadata as inert text and exposes projected preview content', async () => {
    const el = await mount({ title: '<img src=x>', description: '**plain text**' });
    expect(el.shadowRoot?.querySelector('.title')?.textContent).toBe('<img src=x>');
    expect(el.shadowRoot?.querySelector('.description')?.textContent).toBe('**plain text**');
    expect(el.shadowRoot?.querySelector('.title img, .description strong')).toBeNull();
    expect(el.shadowRoot?.querySelector('slot[name="preview"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.preview')?.hasAttribute('inert')).toBe(true);
  });

  it('clips only the bounded preview, leaving action focus outside the public root visible', async () => {
    const el = await mount();
    const root = el.shadowRoot?.querySelector<HTMLElement>('.root');
    const preview = el.shadowRoot?.querySelector<HTMLElement>('.preview');
    const styles = getComputedStyle(preview!);

    expect(getComputedStyle(root!).overflow).toBe('visible');
    expect(styles.maxBlockSize).not.toBe('none');
    expect(styles.maxBlockSize).not.toBe('');
    expect(styles.overflow).toBe('hidden');

    const css = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
      .slice(-1)
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    expect(css).toMatch(/\.preview\s*\{[^}]*border-start-start-radius:\s*max\(0px,/s);
    expect(css).toMatch(/\.preview\s*\{[^}]*border-start-end-radius:\s*max\(0px,/s);
    expect(css).toContain('button:focus-visible');
  });

  it('emits composed requests without links or navigation side effects', async () => {
    const el = await mount(); const events: string[] = [];
    document.body.addEventListener('aui-artifact-open-requested', () => events.push('open'));
    document.body.addEventListener('aui-artifact-download-requested', () => events.push('download'));
    const buttons = el.shadowRoot?.querySelectorAll('button'); buttons?.[0]?.click(); buttons?.[1]?.click();
    expect(events).toEqual(['open', 'download']);
    expect(el.shadowRoot?.querySelector('a')).toBeNull();
  });

  it('keeps draft, generating, failed, and malformed artifacts non-interactive', async () => {
    for (const status of ['draft', 'generating', 'failed', 'unknown'] as const) {
      const el = await mount({ status: status as never });
      const requests: Event[] = [];
      el.addEventListener('aui-artifact-open-requested', (event) => requests.push(event));
      const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')];
      expect(buttons.every((button) => button.disabled)).toBe(true);
      buttons[0]?.click();
      expect(requests).toHaveLength(0);
    }
  });

  it('bounds untrusted metadata in the rendered DOM and request detail', async () => {
    const hugeTitle = '🚀'.repeat(1_000);
    const el = await mount({
      title: hugeTitle,
      description: 'D'.repeat(10_000),
      artifactType: 'A'.repeat(1_000),
      sizeLabel: 'S'.repeat(1_000),
    });
    const title = el.shadowRoot?.querySelector('.title')?.textContent ?? '';
    const description = el.shadowRoot?.querySelector('.description')?.textContent ?? '';
    const metadata = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.metadata > span')];
    expect(title.length).toBeLessThanOrEqual(ARTIFACT_PREVIEW_TEXT_LIMITS.title);
    expect(title.endsWith('…')).toBe(true);
    const finalContentUnit = title.charCodeAt(title.length - 2);
    expect(finalContentUnit < 0xd800 || finalContentUnit > 0xdbff).toBe(true);
    expect(description).toHaveLength(ARTIFACT_PREVIEW_TEXT_LIMITS.description);
    expect(metadata[0]?.textContent).toHaveLength(ARTIFACT_PREVIEW_TEXT_LIMITS.artifactType);
    expect(metadata[2]?.textContent).toHaveLength(ARTIFACT_PREVIEW_TEXT_LIMITS.sizeLabel);

    let requestedTitle = '';
    el.addEventListener('aui-artifact-open-requested', (event) => {
      requestedTitle = (event as CustomEvent<{ title: string }>).detail.title;
    });
    el.shadowRoot?.querySelector<HTMLButtonElement>('[part="open-button"]')?.click();
    expect(requestedTitle).toBe(title);
  });

  it('retains known metadata while disabling requests in loading, streaming, and offline states', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      const requests: unknown[] = [];
      el.addEventListener('aui-artifact-open-requested', (event) => requests.push(event));
      expect(el.shadowRoot?.querySelector('.title')?.textContent).toBe('Quarterly review');
      expect(el.shadowRoot?.querySelector('.notice')?.getAttribute('data-kind')).toBe(state);
      expect(el.shadowRoot?.querySelector('.root')?.getAttribute('aria-busy')).toBe(state === 'offline' ? null : 'true');
      const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')];
      expect(buttons.every((button) => button.disabled)).toBe(true);
      buttons[0]?.click();
      expect(requests).toHaveLength(0);
    }
  });

  it('uses honest empty, malformed, and unknown-status fallbacks', async () => {
    expect((await mount({ title: '', artifactType: '' })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    expect((await mount({ title: '', artifactType: 'PDF' })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ status: 'unknown' as never })).shadowRoot?.querySelector('.status')?.getAttribute('data-status')).toBe('failed');
  });
});

describe('ArtifactPreview catalog entry', () => {
  it('declares states, schemas, events, slots, and adaptation parts', () => {
    for (const state of REQUIRED_STATES) expect(ArtifactPreviewEntry.states[state]).toBeDefined();
    for (const schema of Object.values(ArtifactPreviewEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(ArtifactPreviewEntry.acceptsChildren).toBe(true);
    expect(ArtifactPreviewEntry.events.OpenRequested?.browserName).toBe('aui-artifact-open-requested');
    expect(ArtifactPreviewEntry.events.DownloadRequested?.browserName).toBe('aui-artifact-download-requested');
    expect(ArtifactPreviewEntry.parts).toContain('preview');
  });
});


describe('ArtifactPreview state design', () => {
  beforeEach(() => { clearLocaleContext(document); document.body.innerHTML = ''; });

  it('draws the preview panel over the title while loading', async () => {
    // Metadata is required for a loading state to exist at all: a preview
    // with no title and no type is an authoring defect, and `stateKind` sends
    // it to `error` whatever the host asked for.
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.notice .state-skeleton');
    expect(skeleton?.querySelector('.sk-block')).not.toBeNull();
    expect(skeleton?.querySelector('.sk-line')).not.toBeNull();
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the metadata with the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.title')?.textContent).toBe('Quarterly review');
    expect(el.shadowRoot?.querySelector('.notice .state-dots')).not.toBeNull();
  });

  it('keeps the metadata under offline and marks it stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.title')?.textContent).toBe('Quarterly review');
    expect(el.shadowRoot?.querySelector('.notice .state-stale:not([hidden])')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('gives the %s state its own glyph', async (state) => {
    const el = await mount({ title: '', artifactType: '', state });
    expect(el.shadowRoot?.querySelector('[part~="state-glyph"]')).not.toBeNull();
  });

  it('replaces the preview when there is no metadata to keep', async () => {
    const el = await mount({ title: '', artifactType: '', state: 'loading' });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

import { describeExpandContract, type ExpandableElement } from '../../expandable.test-helper.js';

describeExpandContract({
  eventName: 'aui-artifact-preview-expand-requested',
  name: 'ArtifactPreview',
  surfaceName: 'Quarterly review',
  mount: async (props) => (await mount(props as Partial<ArtifactPreview>)) as unknown as ExpandableElement,
});
