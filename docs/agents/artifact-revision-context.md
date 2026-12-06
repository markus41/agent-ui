# Artifact revision context

ArtifactPreview, DocumentBuilder, DeckBuilder and WorkbookBuilder accept optional `artifactContext`: `{ artifactId, baseVersion, selectionId? }`. Supply opaque host handles, never Graph IDs, tokens or file URLs. They are property-only and are not rendered into HTML. Legacy requests remain unchanged when context is absent.

The context is echoed in open/download/change requests. The host must authorize the artifact, verify the base revision and validate the proposed content before accepting or saving. A local draft revision must not be presented as a persisted file version. `selectionId` is a host correlation anchor, not a report of the builder's current paragraph, slide or cell selection.

Replace the context and content together when switching artifacts or revisions. A context-only change pauses editing until fresh content is supplied; it cannot relabel an old draft as a new artifact. Switching artifact resets local navigation, pending edits and undo history. An unacknowledged revision replacement clears stale history. Events from a preceding render are ignored if the host has already replaced its context or content.

Observed proof: actual Chromium components echoed context, kept opaque IDs out of DOM, rejected invalid context, rejected same-turn stale edits, blocked unpaired context replacements, and cleared stale undo for all three builders. ArtifactPreview open retained exact identity. Existing 51 focused component tests passed with source resolution. Package generation and application persistence/adoption are separate integration requirements.
