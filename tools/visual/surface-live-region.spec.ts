import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('surface-live-region');

type AxChannel = {
  backendNodeId: number;
  axNodeId: string;
  role: string | number | boolean | undefined;
  live: string | number | boolean | undefined;
  atomic: string | number | boolean | undefined;
  name: string | number | boolean | undefined;
  text: string;
};

function attribute(attributes: string[] | undefined, name: string): string | undefined {
  if (attributes === undefined) return undefined;
  const index = attributes.indexOf(name);
  return index === -1 ? undefined : attributes[index + 1];
}

async function axChannel(session: CDPSession, className: string): Promise<AxChannel> {
  const { nodes } = await session.send('DOM.getFlattenedDocument', { depth: -1, pierce: true });
  const domNode = nodes.find((node) => attribute(node.attributes, 'class')?.split(' ').includes(className));
  if (domNode === undefined) throw new Error(`missing ${className} DOM node`);

  const { nodes: axNodes } = await session.send('Accessibility.getPartialAXTree', {
    backendNodeId: domNode.backendNodeId,
    fetchRelatives: true,
  });
  const axNode = axNodes.find((node) => node.backendDOMNodeId === domNode.backendNodeId) ?? axNodes[0];
  if (axNode === undefined) throw new Error(`missing ${className} AX node`);
  const property = (name: string) => axNode.properties?.find((item) => item.name === name)?.value.value;
  const nodesById = new Map(axNodes.map((node) => [node.nodeId, node]));
  const descendantText = (nodeId: string): string[] => {
    const node = nodesById.get(nodeId);
    if (node === undefined) return [];
    return (node.childIds ?? []).flatMap((childId) => {
      const child = nodesById.get(childId);
      return [String(child?.name?.value ?? ''), ...descendantText(childId)];
    });
  };

  return {
    backendNodeId: domNode.backendNodeId,
    axNodeId: axNode.nodeId,
    role: axNode.role?.value,
    live: property('live'),
    atomic: property('atomic'),
    name: axNode.name?.value,
    text: descendantText(axNode.nodeId).join(' ').trim(),
  };
}

async function transition(page: Page, state: string): Promise<void> {
  await page.locator('aui-approval-card').evaluate(async (element, nextState) => {
    const surface = element as HTMLElement & { state: string; updateComplete: Promise<boolean> };
    surface.state = nextState;
    await surface.updateComplete;
    await surface.updateComplete;
  }, state);
}

test('persistent polite and assertive channels retain Chromium AX identity and fixed properties', async ({
  page,
}) => {
  await page.goto(
    `${harness.pageUrl}?${new URLSearchParams({
      entry: 'ApprovalCard',
      theme: 'light',
      brand: 'inherit-host',
      mode: 'inline',
      state: 'ready',
    })}`,
  );
  await page.waitForFunction(() => document.body.dataset.ready === 'true');

  const component = page.locator('aui-approval-card');
  const status = component.locator('.surface-live-status');
  const alert = component.locator('.surface-live-alert');
  await expect(component.locator('.surface-live-region')).toHaveCount(2);
  for (const channel of [status, alert]) {
    await expect(channel).toBeAttached();
    await expect(channel).not.toHaveAttribute('hidden', '');
    await expect(channel).not.toHaveAttribute('aria-hidden', 'true');
    await expect(channel).toHaveText('');
  }
  await expect(status).toHaveAttribute('role', 'status');
  await expect(status).toHaveAttribute('aria-live', 'polite');
  await expect(alert).toHaveAttribute('role', 'alert');
  await expect(alert).toHaveAttribute('aria-live', 'assertive');

  const session = await page.context().newCDPSession(page);
  await session.send('DOM.enable');
  await session.send('Accessibility.enable');
  const initialStatusAx = await axChannel(session, 'surface-live-status');
  const initialAlertAx = await axChannel(session, 'surface-live-alert');
  expect(initialStatusAx).toMatchObject({ role: 'status', live: 'polite', atomic: true, name: '' });
  expect(initialAlertAx).toMatchObject({ role: 'alert', live: 'assertive', atomic: true, name: '' });

  await transition(page, 'loading');
  await expect(status).toContainText('Loading this approval request');
  await expect(alert).toHaveText('');
  const loadingStatusAx = await axChannel(session, 'surface-live-status');
  const loadingAlertAx = await axChannel(session, 'surface-live-alert');
  expect(loadingStatusAx).toMatchObject({
    backendNodeId: initialStatusAx.backendNodeId,
    axNodeId: initialStatusAx.axNodeId,
    role: 'status',
    live: 'polite',
    atomic: true,
  });
  expect(loadingStatusAx.text).toContain('Loading this approval request');
  expect(loadingAlertAx).toMatchObject({ ...initialAlertAx, name: '' });

  await transition(page, 'error');
  await expect(status).toHaveText('');
  await expect(alert).toContainText('Could not show this approval request');
  const errorStatusAx = await axChannel(session, 'surface-live-status');
  const errorAlertAx = await axChannel(session, 'surface-live-alert');
  expect(errorStatusAx).toMatchObject({ ...initialStatusAx, name: '' });
  expect(errorAlertAx).toMatchObject({
    backendNodeId: initialAlertAx.backendNodeId,
    axNodeId: initialAlertAx.axNodeId,
    role: 'alert',
    live: 'assertive',
    atomic: true,
  });
  expect(errorAlertAx.text).toContain('Could not show this approval request');

  await transition(page, 'ready');
  await expect(status).toHaveText('');
  await expect(alert).toHaveText('');
  expect(await axChannel(session, 'surface-live-status')).toEqual(initialStatusAx);
  expect(await axChannel(session, 'surface-live-alert')).toEqual(initialAlertAx);
});

test('a delegated Tabs and FactGrid composition leaves exactly one host-owned announcement through remount', async ({
  page,
}) => {
  await page.goto(
    `${harness.pageUrl}?${new URLSearchParams({
      entry: 'FactGrid',
      theme: 'light',
      brand: 'inherit-host',
      mode: 'inline',
      state: 'ready',
    })}`,
  );
  await page.waitForFunction(() => document.body.dataset.ready === 'true');

  await page.locator('#app').evaluate(async (app) => {
    app.replaceChildren();
    const host = document.createElement('section');
    host.setAttribute('aria-label', 'Agent run');
    const announcement = document.createElement('output');
    announcement.id = 'host-stage';
    announcement.setAttribute('role', 'status');
    announcement.setAttribute('aria-live', 'polite');
    announcement.setAttribute('aria-atomic', 'true');

    const tabs = document.createElement('aui-tabs') as HTMLElement & {
      tabs: readonly { id: string; label: string }[];
      current: string;
      liveRegionMode: string;
      state: string;
      updateComplete: Promise<boolean>;
    };
    tabs.tabs = [{ id: 'run', label: 'Run' }];
    tabs.current = 'run';
    tabs.liveRegionMode = 'delegated';

    const facts = document.createElement('aui-fact-grid') as HTMLElement & {
      label: string;
      facts: readonly { id: string; term: string; value: string }[];
      state: string;
      updateComplete: Promise<boolean>;
    };
    facts.label = 'Run details';
    facts.facts = [{ id: 'stage', term: 'Stage', value: 'Starting' }];
    tabs.append(facts);
    host.append(announcement, tabs);
    app.append(host);
    await Promise.all([tabs.updateComplete, facts.updateComplete]);

    announcement.textContent = 'Checking the local model';
    tabs.state = 'streaming';
    facts.state = 'streaming';
    await Promise.all([tabs.updateComplete, facts.updateComplete]);

    tabs.remove();
    host.append(tabs);
    await Promise.all([tabs.updateComplete, facts.updateComplete]);
  });

  const announcers = page.locator('[role="status"], [role="alert"], [aria-live]');
  await expect(announcers).toHaveCount(1);
  await expect(announcers).toHaveText('Checking the local model');
  expect(await page.locator('aui-tabs').evaluate((element) =>
    element.shadowRoot?.querySelectorAll('.state[data-kind="streaming"]').length,
  )).toBe(1);
  expect(await page.locator('aui-fact-grid').evaluate((element) =>
    element.shadowRoot?.querySelectorAll('.state[data-kind="streaming"]').length,
  )).toBe(1);
  await expect(page.locator('aui-fact-grid .facts')).not.toHaveAttribute('aria-live');
});
