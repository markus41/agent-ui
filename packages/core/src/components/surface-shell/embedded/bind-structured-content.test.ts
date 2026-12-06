import { describe, expect, it } from 'vitest';
import { LitElement } from 'lit';
import { property, state } from 'lit/decorators.js';
import {
  bindStructuredContent,
  bindToolResult,
  declaredElementProperties,
  findSlottedComponent,
  readStructuredContent,
} from './bind-structured-content.js';

/**
 * A real `LitElement`, not a hand-rolled stand-in with a `elementProperties`
 * field bolted on: the whole binding reads that map, so a test that invents
 * its own shape would keep passing after Lit changed the real one.
 */
class ProbeElement extends LitElement {
  @property({ type: String }) accessor label = '';
  @property({ type: Number }) accessor count = 0;
  @property({ attribute: false }) accessor rows: unknown = undefined;
  @state() accessor internal = '';
}
customElements.define('aui-probe-binding', ProbeElement);

function shellWithProbe(): { shell: HTMLElement; probe: ProbeElement } {
  const shell = document.createElement('aui-surface-shell');
  const probe = document.createElement('aui-probe-binding') as ProbeElement;
  shell.append(probe);
  document.body.replaceChildren(shell);
  return { shell, probe };
}

describe('declared element properties', () => {
  it('reads the public reactive properties, excluding internal state', () => {
    const { probe } = shellWithProbe();
    const declared = declaredElementProperties(probe);
    expect([...declared].sort()).toEqual(['count', 'label', 'rows']);
    expect(declared).not.toContain('internal');
  });

  it('returns nothing for a plain element with no Lit metadata', () => {
    expect(declaredElementProperties(document.createElement('div'))).toEqual([]);
  });
});

describe('finding the slotted component', () => {
  it('returns the aui element the built document placed in the shell', () => {
    const { shell, probe } = shellWithProbe();
    expect(findSlottedComponent(shell)).toBe(probe);
  });

  it('ignores non-catalog children and a shell with none', () => {
    const shell = document.createElement('aui-surface-shell');
    shell.append(document.createElement('span'));
    expect(findSlottedComponent(shell)).toBeNull();
    expect(findSlottedComponent(null)).toBeNull();
  });
});

describe('reading the structured half of a tool result', () => {
  it('takes structuredContent and nothing else', () => {
    expect(readStructuredContent({ structuredContent: { label: 'x' } })).toEqual({ label: 'x' });
    expect(readStructuredContent({ content: [{ type: 'text', text: 'x' }] })).toBeUndefined();
    expect(readStructuredContent({ structuredContent: [1, 2] })).toBeUndefined();
    expect(readStructuredContent(undefined)).toBeUndefined();
    expect(readStructuredContent('a string')).toBeUndefined();
  });
});

describe('binding a tool result to the slotted component', () => {
  it('assigns every declared key and reports what it applied', () => {
    const { shell, probe } = shellWithProbe();
    const applied = bindToolResult(shell, {
      structuredContent: { label: 'Open incidents', count: 12, rows: [{ id: 'a' }] },
    });
    expect([...applied].sort()).toEqual(['count', 'label', 'rows']);
    expect(probe.label).toBe('Open incidents');
    expect(probe.count).toBe(12);
    expect(probe.rows).toEqual([{ id: 'a' }]);
  });

  it('ignores keys the component never declared, including DOM members', () => {
    const { shell, probe } = shellWithProbe();
    const applied = bindToolResult(shell, {
      structuredContent: { innerHTML: '<img src=x>', onclick: 'alert(1)', internal: 'no', nope: 1 },
    });
    expect(applied).toEqual([]);
    expect(probe.innerHTML).toBe('');
    expect(probe.getAttribute('onclick')).toBeNull();
    expect(probe.internal).toBe('');
  });

  it('leaves an explicit undefined alone rather than clearing the property', () => {
    const { shell, probe } = shellWithProbe();
    probe.label = 'kept';
    expect(bindToolResult(shell, { structuredContent: { label: undefined } })).toEqual([]);
    expect(probe.label).toBe('kept');
  });

  it('is a no-op for a result with no structured half and for a shell with no component', () => {
    const { shell, probe } = shellWithProbe();
    expect(bindToolResult(shell, { content: [] })).toEqual([]);
    expect(bindToolResult(null, { structuredContent: { label: 'x' } })).toEqual([]);
    expect(bindStructuredContent(probe, undefined)).toEqual([]);
    expect(probe.label).toBe('');
  });
});
