import type { CatalogEntry } from '@ahling_dev/agent-ui-core';
import { samplePayload } from '@ahling_dev/agent-ui-a2ui';

/**
 * Returns the data internal render/inspection tools should mount.
 *
 * A component may provide a correlated, human-readable preview where its
 * schema alone cannot express relationships such as DataGrid row keys matching
 * column keys. Entries without that optional metadata retain the existing
 * schema-derived sample, which keeps registration completely additive.
 * Parsing here returns a fresh Zod-produced value for every mount and also
 * protects tooling from a cast-bypassed, unregistered entry.
 */
export function previewPayload(
  entry: Pick<CatalogEntry, 'props' | 'preview'>,
): Record<string, unknown> {
  if (!entry.preview) return samplePayload(entry.props);
  return entry.props.parse(entry.preview.props);
}
