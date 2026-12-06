export const receiptSource = 'Ten of twelve receipts have been reconciled.';
export const receiptProposal = 'Eleven of twelve receipts have been reconciled.';

export const capacityFixture = {
  shift: 'Morning', planned: 24, actual: 18, accepted: 5,
};

export const artifactViews = [
  {
    name: 'review_harbor_remaining_formula', title: 'Harbor workbook formula review', component: 'DataGrid',
    resourceId: 'harbor-workbook-formula', input: 'none', sample: {},
    description: 'Read the proposed Remaining formula for the Morning capacity row before accepting the sample edit.',
    answer() {
      const { shift, planned, actual, accepted } = capacityFixture;
      const proposed = planned - actual;
      const label = 'Capacity · D2 · draft-1';
      return {
        text: label + '. ' + shift + ' shift planned ' + planned + ', actual ' + actual +
          '. Accepted ' + accepted + '. Proposed formula =B2-C2 returns ' + proposed + '.',
        props: { label, columns: [
          { key: 'shift', label: 'Shift', sortable: false },
          { key: 'accepted', label: 'Accepted', sortable: false },
          { key: 'formula', label: 'Proposed formula', sortable: false },
          { key: 'result', label: 'Result', sortable: false },
        ], rows: [{ shift, accepted, formula: '=B2-C2', result: proposed }] },
      };
    },
  },
  {
    name: 'compare_west_dock_receipt_paragraph', title: 'West Dock report paragraph comparison', component: 'DiffView',
    resourceId: 'west-dock-report-paragraph', input: 'none', sample: {},
    description: 'Read the proposed wording for the first receiving summary paragraph beside the accepted text.',
    answer() {
      return {
        text: 'Receiving summary · paragraph 1 · draft-1. Before: ' + receiptSource + ' Proposed: ' + receiptProposal,
        props: {
          beforeLabel: 'Accepted · draft-1', afterLabel: 'Proposed receiving summary',
          beforeText: receiptSource, afterText: receiptProposal, editable: false,
        },
      };
    },
  },
];
