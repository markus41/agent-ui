import { css, html, render } from 'lit';
import type { z } from 'zod';
import { toTokenOverrides, type UserPreferences } from '@ahling_dev/agent-ui-tokens';
import '@ahling_dev/agent-ui-core/components/button';
import { builderMotion } from '../../../builder-motion.js';
import { artifactContextSchema } from '../../../artifact-context.js';
import { bindStructuredContent, readStructuredContent } from './bind-structured-content.js';
import { discardDraft, hasDraftChanges, openDraft, saveDraft, type DraftSnapshot } from './artifact-draft-state.js';
import { widgetConnections } from './widget-connection.js';

type DraftSchema = z.ZodType<Record<string, unknown>>;
type ArtifactBuilder = {
  readonly id: string;
  readonly tagName: string;
  readonly property: string;
  readonly props: DraftSchema;
  readonly event: { readonly browserName: string; readonly detail: DraftSchema };
};

const draftStyles = css`
  .draft-workspace { display: grid; gap: var(--aui-space-3, 12px); min-inline-size: 0; padding: var(--aui-space-3, 12px); }
  .draft-toolbar { display: grid; gap: var(--aui-space-2, 8px); }
  .draft-actions { display: flex; flex-wrap: wrap; gap: var(--aui-space-2, 8px); align-items: center; }
  .draft-motion { display: flex; align-items: center; gap: var(--aui-space-2, 8px); }
  .draft-motion select { min-block-size: 44px; color: inherit; background: var(--aui-surface-raised, #0b1521); font: inherit; }
  .draft-receipt { min-block-size: 2lh; color: var(--aui-text, #f7f9fc); margin: 0; font: inherit; }
  .draft-receipt[data-saved] { color: var(--aui-color-primary-text, light-dark(#0d6f6a, #3dd6d0)); }
  ${builderMotion}
`;

function setMotion(region: HTMLElement, value: string): void {
  const motion: UserPreferences['motion'] = value === 'none' || value === 'reduced' ? value : 'full';
  for (const name of Object.keys(toTokenOverrides({ motion: 'none' }))) {
    region.style.removeProperty(name);
  }
  for (const [name, duration] of Object.entries(toTokenOverrides({ motion }))) {
    region.style.setProperty(name, duration);
  }
}

export function mountArtifactDraft(config: ArtifactBuilder): void {
  const shell = document.querySelector<HTMLElement>('aui-surface-shell');
  if (!shell) return;
  const connection = widgetConnections.get(shell);
  if (!connection) return;

  const region = document.createElement('div');
  const builder = document.createElement(config.tagName);
  const toolbar = document.createElement('div');
  region.className = 'draft-workspace';
  toolbar.className = 'draft-toolbar';
  const style = document.createElement('style');
  style.textContent = draftStyles.cssText;
  region.append(style, toolbar, builder);
  shell.append(region);
  let snapshot: DraftSnapshot | undefined;
  let revision = 0;

  function context(revision: number) {
    return { artifactId: config.id, baseVersion: String(revision) };
  }

  function paint(next: DraftSnapshot, message: string, saved = false) {
    snapshot = next;
    revision = next.revision;
    bindStructuredContent(builder, { [config.property]: next.draft, artifactContext: context(next.revision) });
    const dirty = hasDraftChanges(next);
    render(html`
      <p class="draft-receipt" data-builder-motion="receipt" ?data-saved=${saved} role="status">${message}</p>
      <div class="draft-actions"><label class="draft-motion"><span id="draft-motion-label">Motion</span>
        <select aria-labelledby="draft-motion-label" @change=${(event: Event) => {
          if (event.currentTarget instanceof HTMLSelectElement) setMotion(region, event.currentTarget.value);
        }}>
          <option value="full">System</option>
          <option value="reduced">Reduced</option>
          <option value="none">Off</option>
        </select>
      </label>
      <aui-button label="Discard edits" ?disabled=${!dirty} @click=${() => paint(discardDraft(next), 'Edits discarded. The last session draft is open.')}>Discard edits</aui-button>
      <aui-button label="Save session draft" tone="primary" ?disabled=${!dirty} @click=${() => paint(saveDraft(next), 'Draft saved for this session.', true)}>Save session draft</aui-button></div>
    `, toolbar);
  }

  function receive(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    if (shell?.getAttribute('state') !== 'ready') return;
    const result = config.props.safeParse(readStructuredContent(event.detail?.result));
    if (!result.success) {
      snapshot = undefined;
      shell?.setAttribute('state', 'error');
      return;
    }
    paint(openDraft(result.data[config.property], revision + 1), 'Sample draft. Edits stay in this app session.');
  }

  function edit(event: Event) {
    if (!snapshot || !(event instanceof CustomEvent)) return;
    const proposal = config.event.detail.safeParse(event.detail);
    if (!proposal.success) return;
    const revision = artifactContextSchema.safeParse(proposal.data.artifactContext);
    if (!revision.success || revision.data.artifactId !== config.id || revision.data.baseVersion !== String(snapshot.revision)) return;
    paint({ ...snapshot, draft: proposal.data[config.property] }, 'Draft has unsaved edits.');
  }

  shell.addEventListener('aui-tool-result', receive, { signal: connection.signal });
  builder.addEventListener(config.event.browserName, edit, { signal: connection.signal });
  connection.signal.addEventListener('abort', () => { region.remove(); }, { once: true });
}
