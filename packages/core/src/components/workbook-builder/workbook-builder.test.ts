import { describe, it, expect } from 'vitest';
import { WorkbookBuilderEntry } from './workbook-builder.js';
import { SAMPLE_WORKBOOK } from './workbook-model.js';

describe('WorkbookBuilder', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(WorkbookBuilderEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(WorkbookBuilderEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });
});

import './workbook-builder.js';
import { describeExpandContract, type ExpandableElement } from '../../expandable.test-helper.js';

describeExpandContract({
  eventName: 'aui-workbook-builder-expand-requested',
  name: 'WorkbookBuilder',
  surfaceName: 'September performance',
  mount: async (props) => {
    const el = document.createElement('aui-workbook-builder') as ExpandableElement & { workbook: unknown };
    el.workbook = SAMPLE_WORKBOOK;
    Object.assign(el, { state: 'ready', ...props });
    document.body.append(el);
    await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    return el;
  },
});
