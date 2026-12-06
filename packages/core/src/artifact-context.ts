import { z } from 'zod';

/** Opaque host handles only: never provider IDs, URLs, credentials or content. */
export const artifactContextSchema = z.object({
  artifactId: z.string().min(1).max(256).describe('Opaque host-owned artifact handle, independent of its display title.'),
  baseVersion: z.string().min(1).max(256).describe('Opaque revision the proposed edit is based on. A draft revision does not imply a saved file.'),
  selectionId: z.string().min(1).max(256).optional().describe('Optional host-owned selection anchor within this exact revision.'),
}).strict().describe('Optional artifact and revision identity. The host must validate authorization and reject stale edits.');

export type ArtifactContext = z.infer<typeof artifactContextSchema>;

/** An invalid supplied context must never silently fall back to a legacy edit. */
export function validArtifactContext(value: unknown): value is ArtifactContext | undefined {
  return value === undefined || artifactContextSchema.safeParse(value).success;
}

export function artifactContextDetail(context: ArtifactContext | undefined): { artifactContext?: ArtifactContext } {
  return context === undefined ? {} : { artifactContext: { ...context } };
}
