export const shiftReportPages = [
  { id: 'inspection', kind: 'page', label: 'Ramp inspection', description: 'The west ramp check is awaiting a final photo.' },
  { id: 'receiving', kind: 'page', label: 'Receiving summary', description: 'Ten receipts have been reconciled. Two are waiting for review.' },
];

export const handoffSlides = [
  { id: 'shift', heading: 'West Dock shift handoff', lines: ['Review ramp access and receipts before the crew changes.'],
    notes: 'Open with the west ramp decision and who owns the next check.' },
  { id: 'inspection', heading: 'Ramp inspection', lines: ['The final photo is still pending.', 'Unload only after the check clears.'],
    notes: 'Confirm whether the night watch has the inspection photo.' },
  { id: 'receipts', heading: 'Receiving summary', lines: ['Ten of twelve receipts have been reconciled.'],
    notes: 'Give the next shift the two unmatched receipt references.' },
];

export const renderReviewViews = [
  {
    name: 'read_west_dock_report_pages', title: 'West Dock report pages', component: 'RenderedPageViewer',
    resourceId: 'west-dock-rendered-report', input: 'none', sample: {},
    description: 'Review the source text of the two accepted pages after a failed refresh.',
    answer() {
      return {
        text: 'West Dock shift report · revision render-1. ' + shiftReportPages.map(page => page.label + ': ' + page.description).join('\n'),
        props: { pages: shiftReportPages, page: 2, view: 'inspect', acceptedRevision: 'render-1', updateStatus: 'failed', disabled: true },
      };
    },
  },
  {
    name: 'read_west_dock_slide_notes', title: 'West Dock speaker notes', component: 'FactGrid',
    resourceId: 'west-dock-slide-notes', input: 'none', sample: {},
    description: 'Read the handoff slide order and the speaker notes for each slide.',
    answer() {
      const label = 'West Dock speaker notes';
      const facts = handoffSlides.map((slide,index) => ({ id: slide.id, term: 'Slide ' + (index+1) + ' · ' + slide.heading, value: slide.notes }));
      return { text: [label, ...facts.map(item => item.term + ': ' + item.value)].join('\n'), props: { label, facts } };
    },
  },
];
