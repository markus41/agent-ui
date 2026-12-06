import { describe, it, expect } from 'vitest';
import { PACKAGE_NAME } from './index.js';

describe('@markus41/agent-ui-a2ui', () => {
  it('names itself', () => {
    expect(PACKAGE_NAME).toBe('@markus41/agent-ui-a2ui');
  });
});
