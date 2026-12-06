import { html, render } from 'lit';
import { acknowledgeConnector, workdayConnectors } from './workday-connectors.ts';

function mount(root: HTMLElement) {
  let calendarAllowed = false;
  let message = '';

  function remedy(event: Event) {
    const result = acknowledgeConnector(event, calendarAllowed);
    if (!result) return;
    calendarAllowed = result.calendarAllowed;
    message = result.message;
    paint();
    root.querySelector<HTMLElement>('#workday-connection-receipt')?.focus();
  }

  function paint() {
    render(html`${workdayConnectors(calendarAllowed, message, remedy)}`, root);
  }

  paint();
}

const root = document.getElementById('dispatch-workday');
if (root) mount(root);
