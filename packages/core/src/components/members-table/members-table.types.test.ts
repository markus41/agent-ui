import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { MembersTableEntry, type Member } from './members-table.js';

type Props = z.infer<typeof MembersTableEntry.props>;

describe('MembersTable json prop types', () => {
  it('accepts a literal shaped like Member where members is expected', () => {
    const member: Member = { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com', role: 'Owner', standing: 'active' };
    expectTypeOf(member).toMatchTypeOf<NonNullable<Props['members']>[number]>();

    // @ts-expect-error -- standing must be active, invited, or suspended.
    const badMember: Member = { id: 'u1', name: 'Ada Lovelace', standing: 'banned' };
    void badMember;
  });
});
