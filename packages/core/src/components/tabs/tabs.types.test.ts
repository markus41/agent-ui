import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { TabsEntry, type TabsTab } from './tabs.js';

type Props = z.infer<typeof TabsEntry.props>;

describe('Tabs json prop types', () => {
  it('accepts a literal shaped like TabsTab where tabs is expected', () => {
    const tab: TabsTab = { id: 'overview', label: 'Overview', badge: '3' };
    expectTypeOf(tab).toMatchTypeOf<NonNullable<Props['tabs']>[number]>();

    // @ts-expect-error -- a badge is a string, not a number.
    const badTab: TabsTab = { id: 'overview', label: 'Overview', badge: 3 };
    void badTab;
  });
});
