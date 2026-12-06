// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import axe from 'axe-core';
import './spacer.js';
import { SpacerEntry, SPACER_AXES, SPACER_SIZES, type Spacer } from './spacer.js';

const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

async function mount(props: Partial<Spacer> = {}): Promise<Spacer> {
  const el = document.createElement('aui-spacer') as Spacer;
  Object.assign(el, props);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function sheet(el: Spacer): string {
  return [...(el.shadowRoot?.querySelectorAll('style') ?? [])]
    .map((node) => node.textContent)
    .join('\n');
}

function emittedParts(el: Spacer): string[] {
  return [...(el.shadowRoot?.querySelectorAll('[part]') ?? [])]
    .flatMap((node) => (node.getAttribute('part') ?? '').split(/\s+/))
    .filter(Boolean);
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('Spacer geometry', () => {
  it('maps every size to the shared token scale on both physical axes', async () => {
    const css = sheet(await mount());
    for (const axis of SPACER_AXES) {
      for (const size of SPACER_SIZES) {
        const property = axis === 'inline' ? 'inline-size' : 'block-size';
        if (size === 'none') {
          expect(css).toMatch(new RegExp(`\\[axis='${axis}'\\]\\[size='none'\\]\\)\\s*\\{[^}]*${property}:\\s*0`));
        } else {
          expect(css).toMatch(
            new RegExp(
              `\\[axis='${axis}'\\]\\[size='${size}'\\]\\)\\s*\\{[^}]*${property}:\\s*var\\(--aui-space-${size},`,
            ),
          );
        }
      }
    }
  });

  it('grows only when requested and never shrinks below its token size', async () => {
    const css = sheet(await mount());
    expect(css).toMatch(/:host\s*\{[^}]*flex-grow:\s*0/);
    expect(css).toMatch(/:host\s*\{[^}]*flex-shrink:\s*0/);
    expect(css).toMatch(/:host\(\[grow\]\)\s*\{[^}]*flex-grow:\s*1/);
  });

  it.each([
    ['axis', 'diagonal', 'inline'],
    ['size', '37px', 'none'],
  ])('normalises unsupported %s rather than accepting arbitrary CSS', async (prop, bad, expected) => {
    const el = await mount({ [prop]: bad } as Partial<Spacer>);
    expect(el[prop as 'axis']).toBe(expected);
    expect(el.getAttribute(prop)).toBe(expected);
  });
});

describe('Spacer semantics and catalog', () => {
  it('is absent from the accessibility tree in its ready state', async () => {
    const el = await mount();
    const root = el.shadowRoot?.querySelector('[part="root"]');
    expect(root?.getAttribute('aria-hidden')).toBe('true');
    expect(root?.textContent).toBe('');
    expect(el.shadowRoot?.querySelector('slot')).toBeNull();
    expect(el.shadowRoot?.querySelector('.surface-live-region')).toBeNull();
    const results = await axe.run(el, {
      rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
    });
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });

  it('declares the complete host-safe contract', () => {
    expect(SpacerEntry.acceptsChildren).toBe(false);
    expect(SpacerEntry.events).toEqual({});
    expect(SpacerEntry.personalization).toBeNull();
    expect(SpacerEntry.parts).toEqual(['root', 'state']);
    expect(SpacerEntry.preview!.props).toMatchObject({ axis: 'block', size: '4', grow: false });
    for (const schema of Object.values(SpacerEntry.props.shape)) expect(schema.description).toBeTruthy();
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready']) {
      expect(SpacerEntry.states[state as 'ready']).toBeDefined();
    }
  });

  it('emits exactly the declared parts across ready and designed states', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const part of emittedParts(await mount({ state }))) seen.add(part);
    }
    expect([...seen].sort()).toEqual([...SpacerEntry.parts].sort());
  });
});
