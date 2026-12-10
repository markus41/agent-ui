import '@ahling_dev/agent-ui-core/components/select';
import '@ahling_dev/agent-ui-core/components/stat-tile';
import { bindReviewQueue } from './review-queue.mjs';

bindReviewQueue({
  team: document.querySelector('aui-select'),
  metric: document.querySelector('aui-stat-tile'),
  status: document.querySelector('[data-review-status]'),
});
const theme = document.querySelector('#theme');

theme.addEventListener('change', () => {
  document.documentElement.dataset.theme = theme.value;
});
