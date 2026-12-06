import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { BreadcrumbEntry, type Crumb } from './breadcrumb.js';

type Props = z.infer<typeof BreadcrumbEntry.props>;

describe('Breadcrumb json prop types', () => {
  it('accepts a literal shaped like Crumb where items is expected', () => {
    const crumb: Crumb = { id: 'accounts', label: 'Accounts', href: '/accounts' };
    expectTypeOf(crumb).toMatchTypeOf<Props['items'][number]>();

    // @ts-expect-error -- a crumb needs a string label, not a number.
    const badCrumb: Crumb = { id: 'accounts', label: 42 };
    void badCrumb;
  });
});
