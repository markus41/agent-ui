import type { ArtifactContext } from '../../../packages/core/dist/artifact-context.js';

type Revision<T> = Readonly<{ number: number; content: T }>;

export type ArtifactProposal<T> = Readonly<{
  context: ArtifactContext;
  before: T;
  after: T;
}>;

export type ArtifactWorkingCopy<T> = Readonly<{
  artifactId: string;
  selectionId: string;
  accepted: Revision<T>;
  pending?: ArtifactProposal<T>;
}>;

export function openWorkingCopy<T>(artifactId: string, selectionId: string, content: T): ArtifactWorkingCopy<T> {
  return { artifactId, selectionId, accepted: { number: 1, content } };
}

export function workingContext<T>(copy: ArtifactWorkingCopy<T>): ArtifactContext {
  return { artifactId: copy.artifactId, baseVersion: 'draft-' + copy.accepted.number, selectionId: copy.selectionId };
}

export function selectWorkingRange<T>(copy: ArtifactWorkingCopy<T>, selectionId: string): ArtifactWorkingCopy<T> {
  return { ...copy, selectionId };
}

export function proposeWorkingEdit<T>(copy: ArtifactWorkingCopy<T>, context: ArtifactContext, after: T): ArtifactWorkingCopy<T> {
  const current = workingContext(copy);
  if (context.artifactId !== current.artifactId || context.baseVersion !== current.baseVersion
    || context.selectionId !== current.selectionId) return copy;
  if (copy.pending && copy.pending.context.selectionId !== context.selectionId) return copy;
  if (JSON.stringify(copy.accepted.content) === JSON.stringify(after)) return copy;
  return { ...copy, pending: { context, before: copy.accepted.content, after } };
}

export function receiveWorkingRevision<T>(copy: ArtifactWorkingCopy<T>, content: T): ArtifactWorkingCopy<T> {
  return { ...copy, accepted: { number: copy.accepted.number + 1, content } };
}

export function hasWorkingConflict<T>(copy: ArtifactWorkingCopy<T>): boolean {
  return copy.pending !== undefined && copy.pending.context.baseVersion !== workingContext(copy).baseVersion;
}

export function acceptWorkingEdit<T>(copy: ArtifactWorkingCopy<T>, expected: ArtifactProposal<T>): ArtifactWorkingCopy<T> {
  if (copy.pending !== expected || hasWorkingConflict(copy)) return copy;
  const next = receiveWorkingRevision(copy, expected.after);
  return discardWorkingEdit(next);
}

export function discardWorkingEdit<T>(copy: ArtifactWorkingCopy<T>): ArtifactWorkingCopy<T> {
  const { pending, ...current } = copy;
  return { ...current, accepted: { ...current.accepted, content: structuredClone(current.accepted.content) } };
}
