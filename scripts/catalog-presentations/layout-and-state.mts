export default {
  Canvas: [{
    name: 'guided-reading',
    label: 'Guided reading',
    description: 'Use a centered reading measure for a focused review that the host closes when finished.',
    props: { heading: 'Revenue review', subheading: 'Read the three-month summary', measure: 'centred', dismissible: false },
  }],
  DecisionCard: [{
    name: 'cancellation-recorded',
    label: 'Cancellation recorded',
    description: 'Show the host’s receipt after a meeting cancellation succeeds.',
    props: { decision: 'approved', execution: 'succeeded', statusCopy: 'Canceled and attendees notified' },
  }],
  DecisionLog: [{
    name: 'latest-decisions-first',
    label: 'Latest decisions first',
    description: 'Lead with the most recent meeting when catching up on changes to a decision.',
    props: { newestFirst: true },
  }],
  Eyebrow: [{
    name: 'section-context',
    label: 'Section context',
    description: 'Use the quiet treatment above a heading to identify the part of an application it belongs to.',
    props: { text: 'Workspace settings', variant: 'default' },
  }],
  FilterBar: [{
    name: 'filters-unavailable',
    label: 'Filters unavailable',
    description: 'Keep the selected filter and counts readable while the host refreshes the queue.',
    props: { disabled: true },
  }],
  NavItem: [{
    name: 'rail-destination',
    label: 'Rail destination',
    description: 'Use the icon rail when the parent navigation keeps category names in a second pane.',
    props: { level: 'rail', chevron: false },
  }],
  PersonProfile: [{
    name: 'directory-without-photo',
    label: 'Directory without a photo',
    description: 'Use an initials fallback when the directory has identity details but no image.',
    props: { imageUrl: undefined, contactActions: [{ action: 'email', label: 'Email' }] },
  }],
  RadioGroup: [{
    name: 'record-density',
    label: 'Choose a record density',
    description: 'Compare a few short display choices in a horizontal group with room for each label.',
    props: {
      name: 'record-density', label: 'Display density', orientation: 'horizontal', value: 'comfortable',
      options: [{ value: 'compact', label: 'Compact' }, { value: 'comfortable', label: 'Comfortable' }],
    },
  }],
  Separator: [{
    name: 'unlabeled-section-break',
    label: 'Unlabeled section break',
    description: 'Separate two already titled sections with a plain horizontal rule.',
    props: { label: '' },
  }],
  SplitShell: [{
    name: 'collapsed-navigation',
    label: 'Collapsed navigation',
    description: 'Keep the navigation rail visible while leaving more room for the main workspace.',
    props: { collapsed: true },
  }],
  Tabs: [{
    name: 'unread-activity',
    label: 'Unread activity',
    description: 'Use a compact set of views with a count where people need to catch up.',
    props: {
      tabs: [{ id: 'all', label: 'All activity' }, { id: 'unread', label: 'Unread', badge: '4' }],
      current: 'unread', variant: 'pill',
    },
  }],
  Textarea: [{
    name: 'review-submitted-note',
    label: 'Review a submitted note',
    description: 'Let readers select and copy a recorded note while keeping edits unavailable.',
    props: { label: 'Submitted handoff', help: '', required: false, rows: 3, readOnly: true },
  }],
  TextInput: [{
    name: 'workspace-search',
    label: 'Workspace search',
    description: 'Use a filled search field on a sidebar and give it a descriptive label.',
    props: { label: 'Search documents', value: '', type: 'search', placeholder: 'Search by title or owner', variant: 'filled' },
  }],
  Timeline: [{
    name: 'latest-milestone',
    label: 'Latest milestone',
    description: 'Use a one-item window to show the current milestone in a narrow sidebar.',
    props: { label: 'Latest briefing milestone', windowSize: 1 },
  }],
};
