export const exhibitFormats = [
  { id: 'live', label: 'Live demo' },
  { id: 'video', label: 'Video' },
  { id: 'gallery', label: 'Images' },
  { id: 'comparison', label: 'Screenshot comparison' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'code', label: 'Code and output' },
];

export const exhibitStills = /** @type {const} */ ([
  { id: 'discovery', kind: 'image', label: 'Discovery Copilot',
    description: 'The saved Shift handoff question is visible next to its source citation.',
    imageUrl: './media/discovery.png' },
  { id: 'assembly', kind: 'image', label: 'Application Assembly',
    description: 'The approved sample dispatch plan lists the four files it would produce.',
    imageUrl: './media/assembly.png' },
]);

export const exhibits = [
  { id: 'discovery-live', format: 'live', title: 'Edit a cited interview question',
    description: 'Follow a source citation, revise the Shift handoff question, and save the edit.',
    href: '../cited-questions/', clip: 'discovery' },
  { id: 'assembly-live', format: 'live', title: 'Review a dispatch plan',
    description: 'Change services, inspect dependencies, and approve the simulated plan.',
    href: '../assembly-review/', clip: 'assembly' },
  { id: 'discovery-video', format: 'video', title: 'Discovery Copilot walkthrough',
    description: 'Watch the cited question edit and save in a short captioned recording.', clip: 'discovery' },
  { id: 'assembly-video', format: 'video', title: 'Application Assembly walkthrough',
    description: 'Watch the plan review and inspect the resulting file list in a captioned recording.', clip: 'assembly' },
  { id: 'workflow-images', format: 'gallery', title: 'Discovery and Assembly stills',
    description: 'Inspect the saved question and the approved sample plan at full size.' },
  { id: 'inspection-comparison', format: 'comparison', title: 'Compare two inspection captures',
    description: 'Slide between matching images, open a finding, and check its exact source.',
    href: '../evidence-review/' },
  { id: 'review-storyboards', format: 'comparison', title: 'Browse review storyboards',
    description: 'Compare six browser, desktop app prototype, and game HUD prototype captures.',
    href: '../evidence-review/storyboard.html' },
  { id: 'mcp-architecture', format: 'architecture', title: 'How an MCP App is delivered',
    description: 'Read how the server, host, and sandboxed app pass data and capabilities.',
    href: '../../docs/mcp-apps/architecture.html' },
  { id: 'component-code', format: 'code', title: 'Run the first component',
    description: 'Change the team in the starter and inspect the code behind the matching review count.',
    href: '../starter/' },
];

function formatLabel(id) {
  return exhibitFormats.find(format => format.id === id)?.label;
}

export const exhibitViews = [
  {
    name: 'list_kit_exhibits', title: 'Kit exhibit directory', component: 'RecordList',
    resourceId: 'kit-exhibit-directory', description: 'Find the format and purpose of each Kit exhibit.',
    input: 'none', sample: {},
    answer() {
      const records = exhibits.map(item => ({
        id: item.id, title: item.title, kind: formatLabel(item.format), note: item.description,
      }));
      return {
        text: records.map(record => record.kind + ': ' + record.title + '\n' + record.note).join('\n\n'),
        props: { label: 'Agent UI Kit exhibits', records },
      };
    },
  },
  {
    name: 'read_kit_exhibit_captions', title: 'Kit exhibit still captions', component: 'FactGrid',
    resourceId: 'kit-exhibit-captions', description: 'Read what the two available exhibit stills show.',
    input: 'none', sample: {},
    answer() {
      const facts = exhibitStills.map(still => ({ id: still.id, term: still.label, value: still.description }));
      return {
        text: facts.map(fact => fact.term + ': ' + fact.value).join('\n'),
        props: { label: 'Exhibit still captions', facts },
      };
    },
  },
];
