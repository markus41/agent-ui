import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { MenuEntry, type MenuItem } from './menu.js';

type Props = z.infer<typeof MenuEntry.props>;

describe('Menu json prop types', () => {
  it('accepts a literal shaped like MenuItem where items is expected', () => {
    const item: MenuItem = { id: 'export', label: 'Export as CSV', icon: 'E', disabled: false, destructive: false };
    expectTypeOf(item).toMatchTypeOf<Props['items'][number]>();

    // @ts-expect-error -- destructive is a boolean, not a string.
    const badItem: MenuItem = { id: 'delete', label: 'Delete', destructive: 'yes' };
    void badItem;
  });
});
