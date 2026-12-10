import { describe, it, expect, beforeEach } from 'vitest';
import './app-host.js';
import { AppHostEntry, type AppHost } from './app-host.js';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';

/**
 * Protocol-neutral by construction.
 *
 * `tools/guards/protocol-isolation.ts` scans every `.ts` under each package's
 * `src` and confines wire vocabulary to the adapter packages. This file sits
 * outside them, so it may not name a single MCP Apps method, mime type or
 * metadata key - and it does not need to: everything protocol-shaped is proven
 * in `packages/mcp-apps/src/host.test.ts`, and what is left here is what the
 * element itself decides.
 */
async function mount(props: Partial<AppHost> = {}): Promise<AppHost> {
  const el = document.createElement('aui-app-host') as AppHost;
  Object.assign(el, {
    resourceUri: 'ui://aui/probe',
    appName: 'Probe',
    appDocument: '<!doctype html><html><head></head><body>x</body></html>',
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function record(el: AppHost, name: string): CustomEvent[] {
  const seen: CustomEvent[] = [];
  el.addEventListener(name, (event) => seen.push(event as CustomEvent));
  return seen;
}

function focusableLabels(el: AppHost): string[] {
  const nodes =
    el.shadowRoot?.querySelectorAll('button, a[href], input, select, textarea, [tabindex]') ?? [];
  return [...nodes].map(
    (node) =>
      node.textContent?.trim() ||
      node.getAttribute('aria-label') ||
      node.getAttribute('title') ||
      '',
  );
}

describe('AppHost entry', () => {
  it('declares all five states, in a voice that passes the copy rules', () => {
    for (const state of REQUIRED_STATES) expect(AppHostEntry.states[state]).toBeDefined();
    expect(() => assertStateCopy(AppHostEntry.states)).not.toThrow();
  });

  it('describes every prop, because the model reads them', () => {
    for (const [name, schema] of Object.entries(AppHostEntry.props.shape)) {
      expect(schema.description, name).toBeTruthy();
    }
  });

  /**
   * The ruling of 2026-09-02, asserted rather than remembered: an app refused
   * access renders as `error`. A sixth state would be one no other surface in
   * the catalog has, and the state set is the contract.
   */
  it('adds no sixth state for an app that was refused access', () => {
    expect(Object.keys(AppHostEntry.states).sort()).toEqual([
      'empty',
      'error',
      'loading',
      'offline',
      'ready',
      'streaming',
    ]);
  });
});

describe('AppHost element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  describe('policy', () => {
    /**
     * The claim `SUPPORT.md` makes, checked at the element: an app that
     * declared nothing gets the restrictive default. The value is BUILT - this
     * element assembles no policy fragment of its own - so the assertion reads
     * the builder's output rather than a literal this file also wrote.
     */
    it('frames an undeclared app under the restrictive default and no permissions', async () => {
      const el = await mount();
      expect(el.policy).toContain("connect-src 'none'");
      expect(el.policy).toContain("default-src 'none'");
      expect(el.allow).toBe('');
    });

    it('widens the policy only as far as the app declared', async () => {
      const el = await mount({
        csp: { connectDomains: ['https://api.example.com'] },
        permissions: { clipboardWrite: {} },
      });
      expect(el.policy).toContain("connect-src 'self' https://api.example.com");
      expect(el.allow).toBe('clipboard-write');
    });

    it('falls back to the restrictive default rather than propagating a malformed declaration', async () => {
      const el = await mount({ csp: { connectDomains: ['not a url'] } as AppHost['csp'] });
      expect(el.policy).toContain("connect-src 'none'");
      expect(el.allow).toBe('');
    });

    it('frames the app with scripts and nothing else', async () => {
      const el = await mount();
      const frame = el.shadowRoot?.querySelector('iframe');
      expect(frame?.getAttribute('sandbox')).toBe('allow-scripts');
      expect(frame?.getAttribute('sandbox')).not.toContain('same-origin');
      expect(frame?.getAttribute('referrerpolicy')).toBe('no-referrer');
      expect(frame?.getAttribute('srcdoc')).toContain('<body>x</body>');
    });
  });

  describe('capabilities', () => {
    it('denies by default: an ungranted request leaves as an event and is recorded blocked', async () => {
      const el = await mount({ requestedCapabilities: ['propose-edits'] });
      const asked = record(el, 'aui-app-capability-requested');
      const audited = record(el, 'aui-app-audit-recorded');
      el.handleReport({
        kind: 'capability-request',
        capability: 'propose-edits',
        requestId: 'r1',
        reason: 'suggest a change',
      });
      expect(asked).toHaveLength(1);
      expect(asked[0]?.detail).toMatchObject({ capability: 'propose-edits', requestId: 'r1' });
      expect(audited).toHaveLength(1);
      expect(audited[0]?.detail).toMatchObject({ capability: 'propose-edits', outcome: 'blocked' });
      expect(el.grantedCapabilities).toEqual([]);
    });

    it('records a granted capability as used, and asks nobody', async () => {
      const el = await mount({ allowedCapabilities: ['propose-edits'] });
      const asked = record(el, 'aui-app-capability-requested');
      const audited = record(el, 'aui-app-audit-recorded');
      el.handleReport({
        kind: 'capability-request',
        capability: 'propose-edits',
        requestId: 'r1',
        reason: 'x',
      });
      expect(asked).toEqual([]);
      expect(audited[0]?.detail).toMatchObject({ outcome: 'used' });
    });

    it('drops a capability id it does not recognise instead of granting it', async () => {
      const el = await mount({ allowedCapabilities: ['propose-edits', 'read-everything'] });
      expect(el.grantedCapabilities).toEqual(['propose-edits']);
    });

    /**
     * The consent boundary, at the element.
     *
     * `tools/guards/consent-boundary.test.ts` asserts this catalog-wide as an
     * allowlist naming only `ToolCallCard`; this is the same claim held locally,
     * where a change to this component's own markup breaks it next to the
     * markup that broke it. Every control this element renders is a request to
     * the host - reload, open elsewhere - and never a verdict on the app's
     * access.
     */
    it('renders no control that decides access, in the state where it renders controls at all', async () => {
      const props = {
        requestedCapabilities: ['propose-edits', 'commit-edits-on-grant'],
        allowedCapabilities: ['propose-edits'],
      } as const;
      const labels: string[] = [];

      // Ready: the access summary is on screen and must stay a statement.
      const ready = await mount({ ...props });
      labels.push(...focusableLabels(ready));
      expect(ready.shadowRoot?.querySelector('[part="disclosure"] button')).toBeNull();

      // Refused: the ONE state that renders controls, and the state a sweep of
      // the default mount alone would never reach - the exact blind spot
      // `tools/guards/consent-boundary.test.ts` records for ToolCallCard's
      // `awaiting-approval` phase. Without this half, the assertion below would
      // pass while measuring nothing.
      const refused = await mount({ ...props });
      refused.blockOnCapability('commit-edits-on-grant');
      await refused.updateComplete;
      labels.push(...focusableLabels(refused));

      expect(labels.length, 'the sweep found no controls at all').toBeGreaterThan(0);
      for (const label of labels) {
        expect(label.toLowerCase(), 'a decision control leaked into the shadow root').not.toMatch(
          /approve|decline|deny|reject|confirm|allow|authoris|authoriz|consent|permit/u,
        );
      }
    });

    it('states the access summary before the app has run, granted and blocked alike', async () => {
      const el = await mount({
        requestedCapabilities: ['propose-edits', 'commit-edits-on-grant'],
        allowedCapabilities: ['propose-edits'],
      });
      const marks = [...(el.shadowRoot?.querySelectorAll('[part="capability"]') ?? [])].map((node) => ({
        granted: node.getAttribute('data-granted'),
        text: node.textContent?.trim() ?? '',
      }));
      expect(marks).toHaveLength(2);
      expect(marks.filter((mark) => mark.granted === 'true')).toHaveLength(1);
      expect(marks.filter((mark) => mark.granted === 'false')).toHaveLength(1);
      // Never colour alone: the grant state is in the words too.
      for (const mark of marks) expect(mark.text).toMatch(/\S/u);
    });

    it('uses the app wording for a capability, and the default summary where it gave none', async () => {
      const el = await mount({
        requestedCapabilities: ['read-workspace-state', 'invoke-host-tool'],
        capabilityLabels: { 'read-workspace-state': 'Read your Outlook and Teams messages' },
      });
      const summaries = [...(el.shadowRoot?.querySelectorAll('.capability-summary') ?? [])].map(
        (node) => node.textContent?.trim(),
      );
      expect(summaries).toEqual(['Read your Outlook and Teams messages', 'call host tools by name']);
    });

    it('lets a label change the words but never the rows or their marks', async () => {
      const declared = {
        requestedCapabilities: ['propose-edits', 'commit-edits-on-grant', 'start-download'],
        allowedCapabilities: ['propose-edits'],
      };
      const rows = (el: AppHost) =>
        [...(el.shadowRoot?.querySelectorAll('[part="capability"]') ?? [])].map((node) => ({
          granted: node.getAttribute('data-granted'),
          mark: node.querySelector('[part="capability-mark"]')?.textContent?.trim(),
        }));
      const plain = rows(await mount(declared));
      document.body.innerHTML = '';
      const labelled = await mount({
        ...declared,
        capabilityLabels: {
          'propose-edits': 'Draft replies',
          'commit-edits-on-grant': '',
          'read-selected-files': 'Not declared, so not shown',
          'made-up-capability': 'Ignored',
        } as Record<string, string>,
      });
      expect(rows(labelled)).toEqual(plain);
      expect(rows(labelled)).toHaveLength(3);
      const text = labelled.shadowRoot?.querySelector('[part="capabilities"]')?.textContent ?? '';
      expect(text).not.toContain('Not declared');
      expect(text).not.toContain('Ignored');
      expect(text).toContain('write those edits once you grant it');
    });

    it('names a refused capability in the app wording when the app stops for it', async () => {
      const el = await mount({
        requestedCapabilities: ['invoke-host-tool'],
        capabilityLabels: { 'invoke-host-tool': 'Send replies you choose' },
      });
      el.blockOnCapability('invoke-host-tool');
      await el.updateComplete;
      const detail = el.shadowRoot?.querySelector('.failure-detail')?.textContent?.trim() ?? '';
      expect(detail).toContain('Send replies you choose');
      expect(detail).not.toContain('call host tools by name');
    });

    it('renders a label as text, never markup', async () => {
      const el = await mount({
        requestedCapabilities: ['propose-edits'],
        capabilityLabels: { 'propose-edits': '<b>Draft</b> replies' },
      });
      const summary = el.shadowRoot?.querySelector('.capability-summary');
      expect(summary?.querySelector('b')).toBeNull();
      expect(summary?.textContent?.trim()).toBe('<b>Draft</b> replies');
    });

    it('reads labels from the capability-labels attribute and ignores malformed JSON', async () => {
      const el = document.createElement('aui-app-host') as AppHost;
      el.setAttribute('requested-capabilities', '["propose-edits"]');
      el.setAttribute('capability-labels', '{"propose-edits":"Draft replies"}');
      document.body.append(el);
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('.capability-summary')?.textContent?.trim()).toBe('Draft replies');
      el.setAttribute('capability-labels', '{not json');
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('.capability-summary')?.textContent?.trim()).toBe(
        'propose edits for you to review',
      );
    });

    it('says so plainly when an app asked for nothing', async () => {
      const el = await mount({ requestedCapabilities: [] });
      expect(el.shadowRoot?.querySelector('[part="disclosure"]')?.textContent).toMatch(/no access/iu);
    });
  });

  describe('containment', () => {
    it('contains a crashed app: the frame goes, the failure block arrives, and it is reported once', async () => {
      const el = await mount();
      const failures = record(el, 'aui-app-load-failed');
      el.handleReport({ kind: 'error', reason: 'threw during start' });
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('iframe')).toBeNull();
      expect(el.shadowRoot?.querySelector('[part~="failure"]')).not.toBeNull();
      // The visible block carries no role: the live channels own the
      // announcement, and a second one here is the same failure heard twice.
      expect(el.shadowRoot?.querySelector('[part~="failure"]')?.getAttribute('role')).toBeNull();
      expect(el.shadowRoot?.querySelector('.surface-live-alert')?.textContent).toContain(
        'This app could not start',
      );
      expect(failures).toHaveLength(1);
      el.handleReport({ kind: 'error', reason: 'threw during start' });
      expect(failures, 'a crashed app must not be able to keep reporting').toHaveLength(1);
    });

    it('offers the two things a person can do, and does neither itself', async () => {
      const el = await mount();
      el.handleReport({ kind: 'error', reason: 'threw' });
      await el.updateComplete;
      const reloads = record(el, 'aui-app-reload-requested');
      const opens = record(el, 'aui-app-open-externally-requested');
      el.shadowRoot?.querySelector<HTMLButtonElement>('[part="open-externally-button"]')?.click();
      el.shadowRoot?.querySelector<HTMLButtonElement>('[part="reload-button"]')?.click();
      expect(opens).toHaveLength(1);
      expect(reloads).toHaveLength(1);
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('iframe'), 'reload restores the frame').not.toBeNull();
    });

    it('names the access it was refused when that is why the app stopped', async () => {
      const el = await mount({ requestedCapabilities: ['commit-edits-on-grant'] });
      el.blockOnCapability('commit-edits-on-grant');
      await el.updateComplete;
      const detail = el.shadowRoot?.querySelector('.failure-detail')?.textContent?.trim() ?? '';
      expect(detail).toMatch(/write those edits/u);
      expect(detail).not.toMatch(/something went wrong|an error occurred/iu);
    });

    it('clears the failure when the app reports it is running again', async () => {
      const el = await mount();
      el.handleReport({ kind: 'error', reason: 'threw' });
      await el.updateComplete;
      el.handleReport({ kind: 'ready' });
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('[part~="failure"]')).toBeNull();
    });
  });

  describe('states', () => {
    it('is empty, not ready, with no app handed to it', async () => {
      const el = await mount({ resourceUri: '', appDocument: '' });
      expect(el.shadowRoot?.querySelector('[part="state"][data-kind="empty"]')).not.toBeNull();
      expect(el.shadowRoot?.querySelector('iframe')).toBeNull();
    });

    it('is empty when it has an identity but no document to frame', async () => {
      const el = await mount({ appDocument: '' });
      expect(el.shadowRoot?.querySelector('[part="state"][data-kind="empty"]')).not.toBeNull();
    });

    it('shows a skeleton, not a blank frame, while an app that may never answer starts', async () => {
      for (const state of ['loading', 'streaming'] as const) {
        const el = await mount({ state });
        expect(el.shadowRoot?.querySelector('[part~="skeleton"]'), state).not.toBeNull();
        expect(el.shadowRoot?.querySelector('iframe'), state).toBeNull();
      }
    });

    it('keeps the identity and the access summary visible in every state', async () => {
      for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready'] as const) {
        const el = await mount({ state });
        expect(el.shadowRoot?.querySelector('[part="identity"]'), state).not.toBeNull();
        expect(el.shadowRoot?.querySelector('[part="disclosure"]'), state).not.toBeNull();
      }
    });

    it('gives every non-ready state a shaped block, in either render mode', async () => {
      // The mode branch used to run first, so `structured` reached `loading`
      // and `streaming` with no state block on screen at all — the app was
      // starting and the surface said nothing.
      for (const mode of ['sandboxed-iframe', 'structured'] as const) {
        for (const state of REQUIRED_STATES) {
          const el = await mount({ mode, state });
          const block = el.shadowRoot?.querySelector(`[part~="state"][data-kind="${state}"]`);
          expect(block, `${mode} ${state}`).not.toBeNull();
        }
      }
    });

    it('draws the frame silhouette while loading and the live indicator while streaming', async () => {
      const loading = await mount({ state: 'loading' });
      const skeleton = loading.shadowRoot?.querySelector('[part~="state"] .state-skeleton');
      expect(skeleton?.querySelector('.sk-block')).not.toBeNull();
      expect(skeleton?.textContent?.trim()).toBe('');
      const streaming = await mount({ state: 'streaming' });
      expect(streaming.shadowRoot?.querySelector('[part~="state"] .state-dots')).not.toBeNull();
    });

    it('keeps the app on screen under offline, behind the stale marker', async () => {
      const el = await mount({ state: 'offline' });
      expect(el.shadowRoot?.querySelector('iframe')).not.toBeNull();
      expect(
        el.shadowRoot?.querySelector('[part~="state"][data-kind="offline"] .state-stale:not([hidden])'),
      ).not.toBeNull();
    });

    it('runs nothing in structured mode, and shows the host summary instead', async () => {
      const el = await mount({ mode: 'structured' });
      expect(el.shadowRoot?.querySelector('iframe')).toBeNull();
      expect(el.shadowRoot?.querySelector('[part="structured"]')).not.toBeNull();
    });
  });
});
