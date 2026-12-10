import { describe, it, expect } from 'vitest';
import { PACKAGE_NAME } from './index.js';

describe('toolchain', () => {
  it('resolves workspace TypeScript exports', () => {
    expect(PACKAGE_NAME).toBe('@ahling_dev/agent-ui-tokens');
  });

  it('runs under a DOM environment', () => {
    const el = document.createElement('div');
    el.style.setProperty('--aui-probe', 'ok');
    expect(el.style.getPropertyValue('--aui-probe')).toBe('ok');
  });
});
