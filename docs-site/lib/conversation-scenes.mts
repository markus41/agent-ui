type Scene = {
  component: string;
  heading: string;
  cue: string;
  line: string;
  props: Record<string, unknown>;
};

type Character = {
  name: string;
  room: string;
  line: string;
  reply: readonly [string, string];
  retry: string;
  scenes: readonly [Scene, Scene, Scene];
};

export const characters = {
  tony: {
    name: 'Tony',
    room: 'The dispatch desk',
    line: 'We’re getting more orders out the door. Tuesday, though? Tuesday owes me an explanation.',
    reply: ['I pulled up ', '. Tell me what jumps out.'],
    retry: 'Give me a component name or something to look for. I can pull up a chart, invoices, or an approval.',
    scenes: [
      {
        component: 'Chart', heading: 'A week at the loading dock', cue: 'Show the dispatch chart',
        line: 'There’s Tuesday. Pick a point to see what went out that day.',
        props: {
          kind: 'area', label: 'Orders out the door', note: 'Orders dispatched each day · example data',
          categories: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
          series: [{ name: 'Dispatched', values: [86, 51, 92, 104, 118] }],
          referenceLines: [{ label: 'Target', value: 90 }],
          expandable: false,
        },
      },
      {
        component: 'DataGrid', heading: 'The invoice queue', cue: 'Find the overdue invoices',
        line: 'Three to look at. Sort by amount, or tick the ones you want to review.',
        props: {
          label: 'April invoices',
          rows: [
            { customer: 'Beacon Freight', amount: 12840, status: { value: 'Overdue', tone: 'danger' } },
            { customer: 'Juniper Supply', amount: 7520, status: { value: 'Review', tone: 'warning' } },
            { customer: 'Morrow Parts', amount: 15300, status: { value: 'Current', tone: 'success' } },
          ],
          expandable: false,
        },
      },
      {
        component: 'WorkItemCard', heading: 'What happened on Tuesday?', cue: 'Put Tuesday on the board',
        line: 'The carrier missed pickup. Here’s the follow-up before we close the week.',
        props: {
          label: 'Dispatch follow-up', title: 'Close out the missed pickup', statusLabel: 'Awaiting review',
          facts: [{ id: 'owner', label: 'Owner', value: 'Dispatch' }, { id: 'orders', label: 'Affected', value: '39 orders' }],
          note: 'Match the late shipments against the carrier’s pickup receipts.',
          actionLabel: '',
        },
      },
    ],
  },
  mach: {
    name: 'Mach Evil',
    room: 'The control room',
    line: 'I’ve moved every recurring meeting to 7:00 a.m. Apparently you still have to approve it.',
    reply: ['I’ve summoned ', '. The controls will obey you. Briefly.'],
    retry: 'The console requires a component name. Try ReasoningPanel, ApprovalCard, or something from the catalog.',
    scenes: [
      {
        component: 'ApprovalCard', heading: 'The 7:00 a.m. decree', cue: 'Bring up the decree',
        line: 'Approve it or spare the team. The power is, regrettably, yours.',
        props: {
          title: 'Move every recurring meeting to 7:00 a.m.', risk: 'high',
          description: 'Mach Evil proposes an aggressive improvement to calendar efficiency.',
          effects: ['Move 14 meetings to 7:00 a.m.', 'Send one extremely unpopular calendar update'],
        },
      },
      {
        component: 'ReasoningPanel', heading: 'The calculation', cue: 'Explain your reasoning',
        line: 'Fine. You may inspect the completely defensible calculation.',
        props: {
          label: 'The case for 7:00 a.m.', summary: 'A meeting at 7:00 is already over at 7:30.',
          detail: 'Assumption: everyone is awake. Confidence in assumption: low. Risk: the attendees may simply decide to ignore me.',
          open: false,
        },
      },
      {
        component: 'StatTile', heading: 'The fallout', cue: 'Show the morale forecast',
        line: 'The morale forecast is in. I am choosing to interpret this as actionable.',
        props: { label: 'Projected team morale', value: 23, unit: '%', delta: -41, caption: 'If the decree passes', trend: [64, 62, 49, 35, 23] },
      },
    ],
  },
  sales: {
    name: 'Sketchy Salesman',
    room: 'The showroom',
    line: 'You look like someone who’d appreciate a complimentary upgrade. That’s why I already added one.',
    reply: ['Can I interest you in ', '? Excellent little piece of kit.'],
    retry: 'Name a component and I’ll see what I’ve got in the back. The catalog has the whole inventory.',
    scenes: [
      {
        component: 'UndoReceipt', heading: 'About that upgrade', cue: 'Show me the receipt',
        line: 'The upgrade was complimentary. The recurring charge has its own personality.',
        props: {
          actionSummary: 'Added the Executive Ambition Pack',
          completedAt: 'Demo order · just now',
          statusCopy: 'Free today. $49 next month. You can remove it now.',
        },
      },
      {
        component: 'DataGrid', heading: 'The actual price', cue: 'Show the hidden fees',
        line: 'This is the transparent pricing sheet. We keep it behind the counter for transparency.',
        props: {
          label: 'Price breakdown · fictional',
          columns: [{ key: 'fee', label: 'Fee', kind: 'text' }, { key: 'amount', label: 'USD', kind: 'number' }],
          rows: [{ fee: 'Complimentary upgrade', amount: 0 }, { fee: 'Convenience', amount: 19 }, { fee: 'Executive ambience', amount: 30 }],
          expandable: false, selectable: false,
        },
      },
      {
        component: 'StatTile', heading: 'A very confident estimate', cue: 'Show your best numbers',
        line: 'Ninety-seven percent of these forecasts came from a survey of me.',
        props: { label: 'Salesman confidence', value: 97, unit: '%', delta: 8, caption: 'Unverified, enthusiastically reported', trend: [89, 88, 94, 92, 97] },
      },
    ],
  },
} as const satisfies Record<string, Character>;

export type CharacterId = keyof typeof characters;

export function characterId(value: string | null | undefined): CharacterId {
  return value === 'mach' || value === 'sales' ? value : 'tony';
}

export function sceneFor(cast: CharacterId, name: string): Scene | undefined {
  const scenes: readonly Scene[] = characters[cast].scenes;
  return scenes.find(scene => scene.component === name);
}
