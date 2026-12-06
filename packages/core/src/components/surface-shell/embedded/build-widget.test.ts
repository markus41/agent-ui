import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { buildWidgetHtml } from './build-widget.js';

it('sets the generated shell to inherit host styling', () => {
  const document = new JSDOM(buildWidgetHtml('')).window.document;
  expect(document.querySelector('aui-surface-shell')?.getAttribute('brand-strength')).toBe('inherit-host');
});

describe('buildWidgetHtml CSP', () => {
  it('authorizes only the exact generated module instead of unsafe inline script', () => {
    const html = buildWidgetHtml('globalThis.widgetStarted = true;');
    const script = html.match(/<script type="module">([\s\S]*?)<\/script>/u)?.[1];

    expect(script).toBe('globalThis.widgetStarted = true;\nstartWidget();');
    const hash = createHash('sha256').update(script!).digest('base64');
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="script-src 'sha256-${hash}'">`,
    );
    expect(html).not.toContain("'unsafe-inline'");
  });

  it('keeps script-closing text inside the one hashed module', () => {
    const html = buildWidgetHtml('</script><script>globalThis.injected = true;</script>');

    expect(new JSDOM(html).window.document.scripts).toHaveLength(1);
    expect(html).toContain('<\\/script><script>globalThis.injected = true;<\\/script>');
  });
});
