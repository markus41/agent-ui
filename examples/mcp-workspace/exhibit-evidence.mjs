import { exhibitStills } from './exhibit-views.mjs';

const revision = '6faeb350133d43b43450e7df440af9dcf2f1d946';

const sources = [
  { id: 'discovery', file: 'discovery.png', date: '2026-12-04',
    sha256: '3f71fb2b288581f23d5785fb76057c2daf1c883f42a66269de0f95ccb8b63f13',
    workflow: '../cited-questions/', record: 'Shift handoff question' },
  { id: 'assembly', file: 'assembly.png', date: '2026-12-04',
    sha256: '4f80cdb08d2a60cc946c4218b164e7812326bef9d974453f8d26b254012d2079',
    workflow: '../assembly-review/', record: 'Dispatch plan' },
];

export const exhibitEvidence = sources.map(source => ({
  ...source, revision, path: 'docs-site/showcase-recipes/media/' + source.file,
  still: exhibitStills.find(item => item.id === source.id),
}));

export const exhibitEvidenceView = {
  name: 'read_kit_exhibit_provenance',
  title: 'Kit exhibit source revisions',
  component: 'FactGrid',
  resourceId: 'kit-exhibit-provenance',
  description: 'Read the exact repository revision and image identity of the two exhibit stills.',
  input: 'none',
  sample: {},
  answer() {
    const facts = exhibitEvidence.flatMap(source => [
      { id: source.id + '-revision', term: source.still.label + ' revision', value: source.revision },
      { id: source.id + '-image', term: source.still.label + ' image', value: source.path },
      { id: source.id + '-digest', term: source.still.label + ' SHA-256', value: source.sha256 },
    ]);
    return {
      text: facts.map(fact => fact.term + ': ' + fact.value).join('\n'),
      props: { label: 'Exhibit source revisions', facts },
    };
  },
};
