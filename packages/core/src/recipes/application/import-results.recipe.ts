import { defineRecipe } from '../define.js';

export const recipe = defineRecipe({
  name: 'import-results',
  title: 'Import results',
  summary: 'Report which records were saved, skipped, or need correction after an import.',
  group: 'application',
  category: 'data',
  uses: ['aui-fact-grid', 'aui-record-header', 'aui-stack', 'aui-text'],
  variants: [{
    name: 'summary',
    html: `<aui-stack id="root">
  <aui-record-header id="header"></aui-record-header>
  <aui-fact-grid id="counts"></aui-fact-grid>
  <aui-text id="note"></aui-text>
</aui-stack>`,
    data: {
      root: { gap: '4', state: 'ready' },
      header: { title: 'Contact import results', meta: 'cedar-contacts.csv · 248 rows processed · Sample data', headingLevel: '2', state: 'ready' },
      counts: {
        label: 'Import counts',
        facts: [
          { id: 'imported', term: 'Imported', value: '236' },
          { id: 'skipped', term: 'Duplicates skipped', value: '8' },
          { id: 'failed', term: 'Need correction', value: '4', note: 'Missing an email address' },
        ],
        state: 'ready',
      },
      note: { text: 'Add email addresses to the four rejected rows, then import those rows again.', state: 'ready' },
    },
  }],
  states: ['ready', 'loading'],
  whenToUse: ['Use after a batch import to show what was saved and explain how to recover rejected rows.'],
});
