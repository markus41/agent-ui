export const setupEnvironmentCards = [
  { id: 'local', label: 'Local workstation', connection: 'Ready', details: 'Can read fixture text and citations.' },
  { id: 'review', label: 'Linked review host', connection: 'Ready', details: 'Can review text and page captures.' },
  { id: 'field', label: 'Field workstation', connection: 'Unreachable', details: 'Last seen at 17:40 UTC. Choose a ready environment to continue.' },
];

export const setupModelCards = [
  { id: 'text', label: 'Harbor Text', provider: 'Harbor Lab', account: 'Local sample', server: 'Local runtime',
    capability: 'Text and cited summaries', machines: ['local', 'review'] },
  { id: 'review', label: 'Harbor Vision', provider: 'Harbor Lab', account: 'Review team sample', server: 'Linked review runtime',
    capability: 'Text and page captures', machines: ['review'] },
];

export const environmentFields = environment => [
  { id: 'environment', path: 'Host', value: environment.label },
  { id: 'connection', path: 'Status', value: environment.connection },
  { id: 'capability', path: 'Can run', value: environment.details },
];

export const modelFacts = model => [
  { id: 'provider', term: 'Provider', value: model.provider },
  { id: 'account', term: 'Account', value: model.account },
  { id: 'server', term: 'Server', value: model.server },
  { id: 'capability', term: 'Capability', value: model.capability },
  { id: 'available', term: 'Available on', value: setupEnvironmentCards.filter(environment =>
    model.machines.includes(environment.id)).map(environment => environment.label).join(', ') },
];

export const agentSetupViews = [
  {
    name: 'read_agent_setup_environment', resourceId: 'agent-setup-environment', title: 'Agent setup environment availability',
    component: 'StatePanel', input: 'none', sample: {},
    description: 'See which fixture environments can run this sample, including the unreachable field workstation.',
    answer() {
      const fields = setupEnvironmentCards.map(environment => ({
        id: environment.id, path: environment.label, value: environment.connection + '. ' + environment.details,
      }));
      return { text: fields.map(field => field.path + ': ' + field.value).join('\n'),
        props: { label: 'Sample environment availability', fields, changes: [], conflict: '' } };
    },
  },
  {
    name: 'read_agent_setup_model', resourceId: 'agent-setup-model', title: 'Agent setup model and provider',
    component: 'FactGrid', input: 'none', sample: {},
    description: 'Read the Harbor Vision provider, account, capability, and compatible host.',
    answer() {
      const label = setupModelCards[1].label;
      const facts = modelFacts(setupModelCards[1]);
      return { text: [label, ...facts.map(fact => fact.term + ': ' + fact.value)].join('\n'), props: { label, facts } };
    },
  },
];
