import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { ListRowEntry, type ListRowAction, type ListRowMenuItem } from './list-row.js';

type Props = z.infer<typeof ListRowEntry.props>;

describe('ListRow json prop types', () => {
  it('accepts a literal shaped like ListRowAction where actions is expected', () => {
    const action: ListRowAction = {
      id: 'open',
      label: 'Open',
      icon: 'O',
      ariaLabel: 'Open Northwind agreement',
      description: 'Opens the agreement in the adjacent pane.',
      pressed: false,
    };
    expectTypeOf(action).toMatchTypeOf<NonNullable<Props['actions']>[number]>();

    // @ts-expect-error -- an action needs a label.
    const badAction: ListRowAction = { id: 'open' };
    void badAction;
  });

  it('accepts a literal shaped like ListRowMenuItem where menuItems is expected', () => {
    const item: ListRowMenuItem = { id: 'archive', label: 'Archive' };
    expectTypeOf(item).toMatchTypeOf<NonNullable<Props['menuItems']>[number]>();

    // @ts-expect-error -- a menu item needs a string id, not a number.
    const badItem: ListRowMenuItem = { id: 1, label: 'Archive' };
    void badItem;
  });
});
