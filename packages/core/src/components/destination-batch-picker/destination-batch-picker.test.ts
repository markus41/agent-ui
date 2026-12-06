import { describe, it, expect } from 'vitest';
import { DestinationBatchPickerEntry } from './destination-batch-picker.js';

describe('DestinationBatchPicker', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(DestinationBatchPickerEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(DestinationBatchPickerEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });
});
