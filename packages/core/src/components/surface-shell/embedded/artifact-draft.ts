import { css } from 'lit';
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

function createDraftToolbar() {
  const root = document.createElement('div');
  root.className = 'draft-toolbar';
  const receipt = document.createElement('p');
  receipt.className = 'draft-receipt';
  receipt.dataset.builderMotion = 'receipt';
  receipt.setAttribute('role', 'status');

  const actions = document.createElement('div');
  actions.className = 'draft-actions';
  const motionLabel = document.createElement('label');
  motionLabel.className = 'draft-motion';
  const label = document.createElement('span');
  label.id = 'draft-motion-label';
  label.textContent = 'Motion';
  const motion = document.createElement('select');
  motion.setAttribute('aria-labelledby', label.id);
  for (const [value, caption] of [['full', 'System'], ['reduced', 'Reduced'], ['none', 'Off']] as const) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = caption;
    motion.append(option);
  }
  motionLabel.append(label, motion);

  const discard = document.createElement('aui-button');
  discard.setAttribute('label', 'Discard edits');
  discard.textContent = 'Discard edits';
  const save = document.createElement('aui-button');
  save.setAttribute('label', 'Save session draft');
  save.setAttribute('tone', 'primary');
  save.textContent = 'Save session draft';
  actions.append(motionLabel, discard, save);
  root.append(receipt, actions);
  return { root, receipt, motion, discard, save };
}

export function mountArtifactDraft(config: ArtifactBuilder): void {
  const foundShell = document.querySelector<HTMLElement>('aui-surface-shell');
  if (!foundShell) return;
  const shell: HTMLElement = foundShell;
  const connection = widgetConnections.get(shell);
  if (!connection) return;

  const region = document.createElement('div');
  const builder = document.createElement(config.tagName);
  const toolbar = createDraftToolbar();
  region.className = 'draft-workspace';
  const style = document.createElement('style');
  style.textContent = draftStyles.cssText;
  region.append(style, builder);
  shell.append(region);
  let snapshot: DraftSnapshot | undefined;
  let revision = 0;
  let hostProps: Record<string, unknown> = {};
  let savedInSession = false;

  function context(revision: number) {
    return { artifactId: config.id, baseVersion: String(revision) };
  }

  function paint(next: DraftSnapshot, message: string, saved = false) {
    snapshot = next;
    revision = next.revision;
    bindStructuredContent(builder, {
      ...hostProps,
      disabled: hostProps.disabled === true,
      [config.property]: next.draft,
      artifactContext: context(next.revision),
    });
    const dirty = hasDraftChanges(next);
    const editable = hostProps.state === 'ready' && hostProps.disabled !== true;
    toolbar.receipt.textContent = message;
    toolbar.receipt.toggleAttribute('data-saved', saved);
    toolbar.discard.toggleAttribute('disabled', !dirty || !editable);
    toolbar.save.toggleAttribute('disabled', !dirty || !editable);
    if (!toolbar.root.isConnected) region.insertBefore(toolbar.root, builder);
  }

  function receive(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    if (shell.getAttribute('state') !== 'ready') return;
    const result = config.props.safeParse(readStructuredContent(event.detail?.result));
    if (!result.success) {
      if (snapshot) {
        paint(snapshot, 'The new sample could not be loaded. Your session draft is still open.', savedInSession);
        return;
      }
      shell.setAttribute('state', 'error');
      return;
    }
    hostProps = result.data;
    if (snapshot && (savedInSession || hasDraftChanges(snapshot))) {
      paint(snapshot, 'A new sample was offered. Your session draft is still open.', savedInSession);
      return;
    }
    paint(openDraft(result.data[config.property], revision + 1), 'Sample draft. Edits stay in this app session.');
  }

  function edit(event: Event) {
    if (!snapshot || hostProps.disabled === true || hostProps.state !== 'ready' || !(event instanceof CustomEvent)) return;
    const proposal = config.event.detail.safeParse(event.detail);
    if (!proposal.success) return;
    const revision = artifactContextSchema.safeParse(proposal.data.artifactContext);
    if (!revision.success || revision.data.artifactId !== config.id || revision.data.baseVersion !== String(snapshot.revision)) return;
    paint({ ...snapshot, draft: proposal.data[config.property] }, 'Draft has unsaved edits.');
  }

  shell.addEventListener('aui-tool-result', receive, { signal: connection.signal });
  builder.addEventListener(config.event.browserName, edit, { signal: connection.signal });
  toolbar.motion.addEventListener('change', () => {
    setMotion(region, toolbar.motion.value);
  }, { signal: connection.signal });
  toolbar.discard.addEventListener('click', () => {
    if (snapshot && !toolbar.discard.hasAttribute('disabled')) paint(discardDraft(snapshot), 'Edits discarded. The last session draft is open.');
  }, { signal: connection.signal });
  toolbar.save.addEventListener('click', () => {
    if (!snapshot || toolbar.save.hasAttribute('disabled')) return;
    savedInSession = true;
    paint(saveDraft(snapshot), 'Draft saved for this session.', true);
  }, { signal: connection.signal });
  connection.signal.addEventListener('abort', () => { region.remove(); }, { once: true });
}
