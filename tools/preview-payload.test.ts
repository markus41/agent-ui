import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { CatalogEntry } from '@ahling_dev/agent-ui-core';
import { samplePayload } from '@ahling_dev/agent-ui-a2ui';
import { previewPayload } from './preview-payload.js';

type PreviewEntry = Pick<CatalogEntry, 'props' | 'preview'>;

describe('previewPayload', () => {
  it('retains the existing schema-derived sample when preview metadata is absent', () => {
    const props = z.object({
      label: z.string(),
      items: z.array(z.string()),
    });
    const entry: PreviewEntry = { props };

    expect(previewPayload(entry)).toEqual(samplePayload(props));
  });

  it('returns a fresh parsed copy of declared preview data for each mount', () => {
    const props = z.object({ items: z.array(z.string()) });
    const entry: PreviewEntry = {
      props,
      preview: { props: { items: ['first', 'second'] } },
    };

    const first = previewPayload(entry);
    (first.items as string[]).push('mutated');

    expect(previewPayload(entry)).toEqual({ items: ['first', 'second'] });
  });
});
