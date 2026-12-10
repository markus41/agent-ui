import { describe, it, expect } from 'vitest';
import { PACKAGE_NAME } from './index.js';

describe('@ahling_dev/agent-ui-a2ui', () => {
  it('names itself', () => {
    expect(PACKAGE_NAME).toBe('@ahling_dev/agent-ui-a2ui');
  });
});
