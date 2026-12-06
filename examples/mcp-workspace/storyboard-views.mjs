export const reviewCollections = [
  {
    id: 'browser', title: 'Browser', name: 'Harbor dispatch',
    provenance: 'Fictional browser review · existing Harbor fixture',
    steps: [
      { id: 'route-board', title: 'Hold at a glance', note: 'The dispatch queue now names the hold and its reason in the same row.',
        clipping: 'Route-board acceptance note: show why a departure is held without opening its detail.',
        decision: 'Keep the inline hold reason.', result: 'Pass', region: 'West Dock status and dispatch note' },
      { id: 'departure-detail', title: 'Next check in context', note: 'The warning moves above vessel details and includes the 08:45 check.',
        clipping: 'Departure acceptance note: give the dispatcher the next check time next to the warning.',
        decision: 'Keep the next check in the tide warning.', result: 'Pass', region: 'Tide advisory below the route title' },
    ],
  },
  {
    id: 'native-app', title: 'Native app', name: 'Field Notes',
    provenance: 'Native-app prototype · screenshots of a fictional desktop UI rendered in Chromium',
    steps: [
      { id: 'notes-list', title: 'Draft state in the list', note: 'The revised list names the unsent draft beside its title.',
        clipping: 'Prototype brief: a reviewer should see which note needs action before opening it.',
        decision: 'Keep the draft state beside the note.', result: 'Pass', region: 'First row in the notes list',
        before: 'The West Dock inventory has no visible state in the list.',
        after: 'The first row labels West Dock inventory as a draft.' },
      { id: 'notes-detail', title: 'Destination before export', note: 'The detail names Local review folder above the export action.',
        clipping: 'Prototype brief: show where the file will land while the person can still review its contents.',
        decision: 'Verify the destination label on a native host.', result: 'Needs native check',
        region: 'Destination in the export panel',
        before: 'The export panel shows a button with no destination.',
        after: 'The export panel names Local review folder in text.' },
    ],
  },
  {
    id: 'game', title: 'Game', name: 'Lantern trail',
    provenance: 'Game HUD prototype · screenshots of fictional play states rendered in Chromium',
    steps: [
      { id: 'trail-waypoint', title: 'Waypoint in context', note: 'The revised waypoint names the bridge and gives the player its distance.',
        clipping: 'HUD prototype brief: pair the map marker with a named destination and a distance.',
        decision: 'Keep the bridge label and distance.', result: 'Pass', region: 'Route marker on the trail map',
        before: 'The map shows a marker with no destination name.',
        after: 'The marker reads Willow Bridge and 18 m.' },
      { id: 'trail-objective', title: 'Remaining lanterns', note: 'The objective states how many lanterns remain and what to do next.',
        clipping: 'HUD prototype brief: when the score changes, retain the objective text until the route is complete.',
        decision: 'Check objective readability during play.', result: 'Needs playtest', region: 'Objective below the trail title',
        before: 'A number shows progress without an action.',
        after: 'The HUD says Light 2 more lanterns along the trail.' },
    ],
  },
];

const records = reviewCollections.flatMap(collection => collection.steps.map(step => ({
  id: step.id, title: step.title, kind: collection.title, note: step.note,
})));

export const storyboardViews = [
  {
    name: 'list_evidence_storyboards', title: 'Evidence storyboard steps', component: 'RecordList',
    resourceId: 'evidence-storyboard-steps', description: 'Read the six review steps by surface and the observation at each.',
    input: 'none', sample: {},
    answer() {
      return {
        text: records.map(record => record.kind + ' · ' + record.title + '\n' + record.note).join('\n\n'),
        props: { label: 'Evidence review steps', records },
      };
    },
  },
  {
    name: 'read_game_storyboard_finding', title: 'Game HUD review finding', component: 'DecisionCard',
    resourceId: 'game-storyboard-finding', description: 'Read the Lantern trail objective finding and what still needs a playtest.',
    input: 'none', sample: {},
    answer() {
      const game = reviewCollections[2];
      const step = game.steps[1];
      return {
        text: [step.note, step.clipping, step.decision, step.result, game.provenance].join('\n'),
        props: {
          summary: step.decision, question: step.note, statusCopy: step.result,
          tone: 'caution', decision: 'pending', execution: 'idle',
        },
      };
    },
  },
];
