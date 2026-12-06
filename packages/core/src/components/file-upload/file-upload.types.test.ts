import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { FileUploadEntry, type FileUploadItem } from './file-upload.js';

type Props = z.infer<typeof FileUploadEntry.props>;

describe('FileUpload json prop types', () => {
  it('accepts a literal shaped like FileUploadItem where selectedFiles is expected', () => {
    const item: FileUploadItem = { id: 'f1', name: 'brief.pdf', sizeLabel: '1.2 MB', mediaType: 'application/pdf', status: 'complete' };
    expectTypeOf(item).toMatchTypeOf<NonNullable<Props['selectedFiles']>[number]>();

    // @ts-expect-error -- status must be a known file upload status.
    const badItem: FileUploadItem = { id: 'f1', name: 'brief.pdf', status: 'exploded' };
    void badItem;
  });
});
