import { describe, it, expect } from 'vitest';
import './rendered-page-viewer.js';
import { RenderedPageViewerEntry, type RenderedPageViewer } from './rendered-page-viewer.js';
import { describeExpandContract, type ExpandableElement } from '../../expandable.test-helper.js';

const PAGES = [
  { id: 'one', kind: 'page', label: 'Executive summary', description: 'Quarterly results.' },
  { id: 'two', kind: 'page', label: 'Key performance indicators' },
] as const;

async function mount(props: Partial<RenderedPageViewer> = {}): Promise<RenderedPageViewer> {
  const el = document.createElement('aui-rendered-page-viewer') as RenderedPageViewer;
  Object.assign(el, { pages: PAGES, page: 1, view: 'overview', state: 'ready', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describeExpandContract({
  eventName: 'aui-rendered-page-viewer-expand-requested',
  name: 'RenderedPageViewer',
  // The overview's own heading, which is what a person is asking to see at
  // size — not the element's tag, and not the word "viewer".
  surfaceName: 'Dashboard overview',
  mount: async (props) => (await mount(props as Partial<RenderedPageViewer>)) as unknown as ExpandableElement,
});

describe('RenderedPageViewer on a canvas', () => {
  it('names the inspected item once the host has accepted one', async () => {
    const el = await mount({ view: 'inspect', page: 2, expandable: true });
    expect(el.shadowRoot?.querySelector('.expand')?.getAttribute('aria-label')).toBe(
      'Open canvas: Key performance indicators',
    );
  });

  it('declares the expand request on its entry, so a declarative host can hear it', () => {
    expect(RenderedPageViewerEntry.events.Expanded?.browserName).toBe('aui-rendered-page-viewer-expand-requested');
  });
});
