export const planGap = {
  id: 'west', label: 'West Dock · 09:00–09:30 UTC', capacity: null,
  reason: 'West Dock closed for a ramp inspection. Dispatch did not report replacement capacity for this slot.',
};

export const planAlternatives = [
  { id: 'east', label: 'East Dock · 09:15–09:45 UTC', capacity: 18, delay: 15,
    reason: 'East Dock is staffed and holds all 18 crates with a 15-minute delay.' },
  { id: 'west-late', label: 'West Dock · 10:00–10:30 UTC', capacity: 24, delay: 60,
    reason: 'West Dock can accept 24 crates after inspection, with a 60-minute delay.' },
];

export const loadCrates = 18;
export const planPhases = [
  'Waiting for dock availability', 'Checking crate capacity', 'Comparing dispatch times',
];

export function capacityLabel(slot) {
  return slot.capacity === null ? 'Unavailable' : slot.capacity + ' crates';
}

export function slotFacts(slot) {
  return [
    { id: 'slot', term: 'Dispatch window', value: slot.label },
    { id: 'capacity', term: 'Reported capacity', value: capacityLabel(slot) },
    { id: 'load', term: 'Assigned load', value: loadCrates + ' crates' },
  ];
}

export function planTradeoffs(slot) {
  return [
    ...slotFacts(slot),
    { id: 'delay', term: 'Delay from 09:00 UTC', value: slot.delay + ' min' },
    { id: 'space', term: 'Spare capacity', value: (slot.capacity - loadCrates) + ' crates' },
  ];
}

export const planReviewViews = [
  {
    name: 'read_sample_dispatch_gap', title: 'Unavailable dispatch slot', component: 'StatePanel',
    resourceId: 'sample-dispatch-gap', description: 'Read the closed dock and both reported alternatives.',
    input: 'none', sample: {},
    answer() {
      const fields = [
        { id: 'gap', path: 'Unavailable slot', value: planGap.label },
        ...planAlternatives.map(slot => ({
          id: slot.id, path: slot.label, value: capacityLabel(slot) + ' · ' + slot.delay + ' min later',
        })),
      ];
      return { text: planGap.reason + '\n' + fields.map(field => field.path + ' · ' + field.value).join('\n'),
        props: { label: 'Dispatch availability', changes: [], conflict: '', fields: [{ id: 'reason', path: 'Closure reason', value: planGap.reason }, ...fields] } };
    },
  },
  {
    name: 'read_sample_dispatch_tradeoffs', title: 'East Dock tradeoffs', component: 'FactGrid',
    resourceId: 'sample-dispatch-tradeoffs', description: 'Read the East Dock window, capacity and delay for the 18-crate load.',
    input: 'none', sample: {},
    answer() {
      const facts = planTradeoffs(planAlternatives[0]);
      return { text: facts.map(fact => fact.term + ' · ' + fact.value).join('\n'),
        props: { label: 'East Dock tradeoffs', facts } };
    },
  },
];
