import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext } from '../../localization.js';
import './conversation-map.js';
import {
  CONVERSATION_TURN_KINDS,
  ConversationMapEntry,
  type ConversationMap,
  type ConversationTurn,
} from './conversation-map.js';

const TURNS: ConversationTurn[] = [
  { id: 't1', kind: 'question', title: 'Which renewals are due?', at: '09:40' },
  { id: 't2', kind: 'answer', title: 'Four are due.' },
  { id: 't3', kind: 'action-applied', title: 'Created 4 tasks' },
  { id: 't4', kind: 'undo-point', title: 'Before the tasks', receiptId: 'r1', undoPhase: 'reversible' },
  { id: 't5', kind: 'output-produced', title: 'Summary.docx' },
  { id: 't6', kind: 'undo-point', title: 'Before the summary', receiptId: 'r2', undoPhase: 'reversed' },
];

async function mount(props: Partial<ConversationMap> = {}): Promise<ConversationMap> {
  const el = document.createElement('aui-conversation-map') as ConversationMap;
  Object.assign(el, { label: 'This conversation', turns: TURNS, current: 't3', state: 'ready', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const q = <T extends Element = Element>(el: Element, sel: string) => el.shadowRoot!.querySelector<T>(sel);
const qa = (el: Element, sel: string) => [...el.shadowRoot!.querySelectorAll(sel)];

function listen(name: string): unknown[] {
  const seen: unknown[] = [];
  document.body.addEventListener(name, (e) => seen.push((e as CustomEvent).detail));
  return seen;
}

describe('ConversationMap element', () => {
  beforeEach(() => { clearLocaleContext(document); document.body.replaceChildren(); });

  it('draws every step in order, marks the current one, and jumps by id', async () => {
    const el = await mount();
    expect(qa(el, '.turn').map((n) => n.getAttribute('data-kind'))).toEqual(TURNS.map((t) => t.kind));
    expect(q(el, '.turn[aria-current="step"] .jump')?.textContent).toBe('Created 4 tasks');
    const seen = listen('aui-jump');
    (qa(el, '.jump')[1] as HTMLButtonElement).click();
    expect(seen).toEqual([{ turnId: 't2' }]);
  });

  it('filters by kind with pressed toggles, emitting nothing', async () => {
    const el = await mount();
    const seen = listen('aui-jump');
    const answers = qa(el, '.filter').find((b) => b.textContent === 'Answers') as HTMLButtonElement;
    answers.click();
    await el.updateComplete;
    expect(qa(el, '.turn').map((n) => n.getAttribute('data-kind'))).toEqual(['answer']);
    expect(answers.getAttribute('aria-pressed')).toBe('true');
    expect(el.filter).toBe('answer');
    expect(seen).toEqual([]);
  });

  it('collects outputs in a side list that jumps to the producing step', async () => {
    const el = await mount();
    const seen = listen('aui-jump');
    expect(qa(el, '.output').map((n) => n.textContent)).toEqual(['Summary.docx']);
    (q(el, '.output') as HTMLButtonElement).click();
    expect(seen).toEqual([{ turnId: 't5' }]);
  });

  it('confirms before undoing, focuses Keep, and reports the receipt only on the second press', async () => {
    const el = await mount();
    const seen = listen('aui-undo');
    expect(qa(el, '.undo')).toHaveLength(1);
    (q(el, '.undo') as HTMLButtonElement).click();
    await el.updateComplete; await el.updateComplete;
    expect(seen).toEqual([]);
    expect(el.shadowRoot!.activeElement?.className).toBe('confirm-keep');
    (q(el, '.confirm-undo') as HTMLButtonElement).click();
    expect(seen).toEqual([{ receiptId: 'r1' }]);
  });

  it('Keep and Escape both cancel without reporting', async () => {
    const el = await mount();
    const seen = listen('aui-undo');
    (q(el, '.undo') as HTMLButtonElement).click();
    await el.updateComplete;
    (q(el, '.confirm-keep') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(q(el, '.confirm')).toBeNull();
    (q(el, '.undo') as HTMLButtonElement).click();
    await el.updateComplete;
    q(el, '.confirm')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    expect(q(el, '.confirm')).toBeNull();
    expect(seen).toEqual([]);
  });

  it('never offers undo for a non-reversible, unknown-phase, or receipt-less point', async () => {
    const el = await mount({
      turns: [
        { id: 'a', kind: 'undo-point', title: 'A', receiptId: 'r', undoPhase: 'irreversible' },
        { id: 'b', kind: 'undo-point', title: 'B', receiptId: 'r', undoPhase: 'maybe' as never },
        { id: 'c', kind: 'undo-point', title: 'C', undoPhase: 'reversible' },
      ],
    });
    expect(qa(el, '.undo')).toHaveLength(0);
    expect(qa(el, '.phase').map((n) => n.getAttribute('data-phase'))).toEqual(['irreversible', 'irreversible', 'irreversible']);
  });

  it('disables undo while streaming and offline; jump stays available offline', async () => {
    const streaming = await mount({ state: 'streaming' });
    expect((q(streaming, '.undo') as HTMLButtonElement).disabled).toBe(true);
    expect((q(streaming, '.jump') as HTMLButtonElement).disabled).toBe(true);
    const offline = await mount({ state: 'offline' });
    expect((q(offline, '.undo') as HTMLButtonElement).disabled).toBe(true);
    expect((q(offline, '.jump') as HTMLButtonElement).disabled).toBe(false);
  });

  it('uses empty for no steps and error for duplicate or unknown-kind steps', async () => {
    expect(q(await mount({ turns: [] }), '.state')?.getAttribute('data-kind')).toBe('empty');
    expect(q(await mount({ turns: [TURNS[0]!, TURNS[0]!] }), '.state')?.getAttribute('data-kind')).toBe('error');
    expect(q(await mount({ turns: [{ id: 'x', kind: 'chat' as never, title: 'X' }] }), '.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('ConversationMap catalog entry', () => {
  it('declares states, described props, both events, and a preview covering every kind', () => {
    for (const state of REQUIRED_STATES) expect(ConversationMapEntry.states[state]).toBeDefined();
    for (const schema of Object.values(ConversationMapEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(ConversationMapEntry.events.Jump?.browserName).toBe('aui-jump');
    expect(ConversationMapEntry.events.Undo?.browserName).toBe('aui-undo');
    const kinds = new Set((ConversationMapEntry.preview!.props!.turns as ConversationTurn[]).map((t) => t.kind));
    expect([...kinds].sort()).toEqual([...CONVERSATION_TURN_KINDS].sort());
  });
});
