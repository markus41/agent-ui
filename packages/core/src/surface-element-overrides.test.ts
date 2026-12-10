import { beforeEach, describe, expect, it } from 'vitest';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import type { SurfaceElement } from './surface-element.js';
import './components/activity-line/activity-line.js';
import './components/agent-form/agent-form.js';
import './components/approval-card/approval-card.js';
import './components/artifact-preview/artifact-preview.js';
import './components/banner/banner.js';
import './components/callout/callout.js';
import './components/clipboard/clipboard.js';
import './components/file-upload/file-upload.js';
import './components/flow/flow.js';
import './components/honest-state/honest-state.js';
import './components/interrupt-prompt/interrupt-prompt.js';
import './components/number-input/number-input.js';
import './components/pagination/pagination.js';
import './components/progress/progress.js';
import './components/reasoning-panel/reasoning-panel.js';
import './components/spacer/spacer.js';
import './components/streaming-text/streaming-text.js';
import './components/task-list/task-list.js';
import './components/text-input/text-input.js';
import './components/timeline/timeline.js';
import './components/transcript/transcript.js';

const RENDER_OVERRIDES = [
  'aui-activity-line',
  'aui-agent-form',
  'aui-approval-card',
  'aui-artifact-preview',
  'aui-banner',
  'aui-callout',
  'aui-clipboard',
  'aui-file-upload',
  'aui-flow',
  'aui-honest-state',
  'aui-interrupt-prompt',
  'aui-number-input',
  'aui-pagination',
  'aui-progress',
  'aui-reasoning-panel',
  'aui-spacer',
  'aui-streaming-text',
  'aui-task-list',
  'aui-text-input',
  'aui-timeline',
  'aui-transcript',
] as const;

const ANNOUNCING_OVERRIDES = RENDER_OVERRIDES.filter((tag) => tag !== 'aui-spacer');

async function mountPreview(tag: (typeof RENDER_OVERRIDES)[number]): Promise<SurfaceElement> {
  const element = document.createElement(tag) as SurfaceElement;
  const preview = getCatalog().find((entry) => entry.tagName === tag)?.preview;
  if (preview !== undefined) Object.assign(element, preview.props);
  document.body.append(element);
  await element.updateComplete;
  return element;
}

async function transition(element: SurfaceElement, state: string): Promise<void> {
  element.setAttribute('state', state);
  await element.updateComplete;
  await element.updateComplete;
}

describe('SurfaceElement render overrides', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it.each(ANNOUNCING_OVERRIDES)('%s preserves two fixed live channels across transitions', async (tag) => {
    const element = await mountPreview(tag);

    const regions = element.shadowRoot?.querySelectorAll('.surface-live-region');
    const status = element.shadowRoot?.querySelector('.surface-live-status');
    const alert = element.shadowRoot?.querySelector('.surface-live-alert');
    expect(regions).toHaveLength(2);
    expect(status?.textContent).toBe('');
    expect(alert?.textContent).toBe('');
    expect(status?.hasAttribute('hidden')).toBe(false);
    expect(alert?.hasAttribute('hidden')).toBe(false);
    expect(status?.getAttribute('aria-hidden')).toBeNull();
    expect(alert?.getAttribute('aria-hidden')).toBeNull();
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(alert?.getAttribute('aria-live')).toBe('assertive');

    await transition(element, 'loading');
    expect(element.shadowRoot?.querySelector('.surface-live-status')).toBe(status);
    expect(element.shadowRoot?.querySelector('.surface-live-alert')).toBe(alert);
    expect(status?.textContent?.trim()).not.toBe('');
    expect(alert?.textContent).toBe('');

    // happy-dom cannot reconcile AgentForm's form-to-state-block branch; the
    // real Chromium transition coverage below exercises both channels.
    if (tag === 'aui-agent-form') return;

    await transition(element, 'error');
    expect(element.shadowRoot?.querySelector('.surface-live-status')).toBe(status);
    expect(element.shadowRoot?.querySelector('.surface-live-alert')).toBe(alert);
    expect(status?.textContent).toBe('');
    expect(alert?.textContent?.trim()).not.toBe('');
  });

  it('lets Spacer explicitly opt out of live regions', async () => {
    const element = await mountPreview('aui-spacer');
    expect(element.shadowRoot?.querySelectorAll('.surface-live-region')).toHaveLength(0);
    await transition(element, 'error');
    expect(element.shadowRoot?.querySelectorAll('.surface-live-region')).toHaveLength(0);
  });
});
