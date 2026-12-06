import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { TaskListEntry, type TaskListItem } from './task-list.js';

type Props = z.infer<typeof TaskListEntry.props>;

describe('TaskList json prop types', () => {
  it('accepts a literal shaped like TaskListItem where tasks is expected', () => {
    const task: TaskListItem = { id: 't1', title: 'Draft brief', status: 'current', assignee: 'Ada', progress: 40 };
    expectTypeOf(task).toMatchTypeOf<NonNullable<Props['tasks']>[number]>();

    // @ts-expect-error -- progress is a number, not a string.
    const badTask: TaskListItem = { id: 't1', title: 'Draft brief', progress: '40%' };
    void badTask;
  });
});
