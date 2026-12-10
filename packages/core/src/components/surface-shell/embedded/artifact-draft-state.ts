export type DraftSnapshot = {
  readonly accepted: unknown;
  readonly draft: unknown;
  readonly revision: number;
};

export function openDraft(content: unknown, revision = 1): DraftSnapshot {
  return { accepted: content, draft: content, revision };
}

export function hasDraftChanges({ accepted, draft }: DraftSnapshot): boolean {
  return JSON.stringify(accepted) !== JSON.stringify(draft);
}

export function saveDraft(draft: DraftSnapshot): DraftSnapshot {
  return openDraft(structuredClone(draft.draft), draft.revision + 1);
}

export function discardDraft(draft: DraftSnapshot): DraftSnapshot {
  return openDraft(draft.accepted, draft.revision + 1);
}
