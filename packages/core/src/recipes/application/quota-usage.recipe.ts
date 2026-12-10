import { defineRecipe } from '../define.js';

export const recipe = defineRecipe({
  name: 'quota-usage',
  title: 'Quota usage',
  summary: 'Compare current consumption with a known limit for each resource.',
  group: 'application',
  category: 'data',
  uses: ['aui-meter', 'aui-record-header', 'aui-stack', 'aui-text'],
  variants: [{
    name: 'summary',
    html: `<aui-stack id="root">
  <aui-record-header id="header"></aui-record-header>
  <aui-meter id="storage"></aui-meter>
  <aui-meter id="exports"></aui-meter>
  <aui-text id="note"></aui-text>
</aui-stack>`,
    data: {
      root: { gap: '4', state: 'ready' },
      header: { title: 'Workspace quotas', meta: 'Cedar Archive · Sample data', headingLevel: '2', state: 'ready' },
      storage: { label: 'Archive storage', value: 72, max: 100, reading: '72 of 100 GB used', state: 'ready' },
      exports: { label: 'Daily exports', value: 12, max: 10, reading: '12 of 10 used · 2 over limit', state: 'ready' },
      note: { text: 'The export quota resets at midnight UTC. Archived files count toward storage until they expire.', tone: 'muted', state: 'ready' },
    },
  }],
  states: ['ready', 'offline'],
  whenToUse: ['Use when someone needs to compare current consumption with a fixed quota and see when the quota resets.'],
});
