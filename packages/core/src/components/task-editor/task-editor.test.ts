import { describe, expect, it } from 'vitest';
import type { Select } from '../select/select.js';
import { TaskEditor, TaskEditorEntry } from './task-editor.js';
import { SAMPLE_TASK_BOARD, SAMPLE_TASK_OWNERS } from './task-model.js';

describe('TaskEditor', () => {
  it('declares all five non-ready states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) expect(TaskEditorEntry.states[state as 'loading']).toBeDefined();
  });

  it('describes every prop', () => {
    for (const schema of Object.values(TaskEditorEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('restores the confirmed owner when the host re-delivers an unchanged task', async () => {
    const editor = new TaskEditor();
    editor.board = SAMPLE_TASK_BOARD;
    editor.owners = SAMPLE_TASK_OWNERS;
    editor.selectedTaskId = SAMPLE_TASK_BOARD.tasks[0]!.id;
    document.body.append(editor);
    try {
      await editor.updateComplete;
      const owner = editor.shadowRoot?.querySelector<Select>('aui-select[label="Owner"]');
      const control = owner?.shadowRoot?.querySelector('select');
      if (!owner || !control) throw new Error('The owner control is missing');
      const confirmed = control.value;
      const proposed = SAMPLE_TASK_OWNERS.find(item => item.id !== confirmed);
      if (!proposed) throw new Error('The sample needs a different owner');
      control.value = proposed.id;
      control.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      editor.board = structuredClone(SAMPLE_TASK_BOARD);
      await editor.updateComplete;
      await owner.updateComplete;
      expect(control.value).toBe(confirmed);
    } finally {
      editor.remove();
    }
  });
});
