import { workdayConnectors as connectionFixtures, workdayConnectionLabels as labels } from '../../../examples/mcp-workspace/workday-fixtures.mjs';
import { html } from 'lit';
import '../../../packages/core/dist/components/badge/badge.js';
import '../../../packages/core/dist/components/capability-checklist/capability-checklist.js';
import '../../../packages/core/dist/components/list-row/list-row.js';
import { eventText } from './workspace-browser.ts';

type ConnectorState = 'ready' | 'blocked' | 'unavailable' | 'needs-your-consent';
type Connector = {
  id: string;
  source: string;
  account: string;
  capability: string;
  state: ConnectorState;
  reason: string;
  remedy?: { action: string; label: string };
};

export const connectorFixtures: readonly Connector[] = connectionFixtures;

export function acknowledgeConnector(event: Event, calendarAllowed: boolean) {
  const action = eventText(event, 'action');
  const id = eventText(event, 'capabilityId');
  const connector = connectorFixtures.find(item => item.id === id && item.remedy?.action === action);
  if (!connector) return;
  switch (connector.id) {
    case 'calendar':
      if (!calendarAllowed) return { calendarAllowed: true, message: 'Sample Calendar can now read meeting times for Dispatch Room.' };
      break;
    case 'archive':
      return { calendarAllowed, message: 'Unfiled evidence stays in the local queue until the archive responds.' };
    case 'finance':
      return { calendarAllowed, message: 'Finance reader access requires the Finance workspace owner in the original system.' };
  }
}

export function workdayConnectors(calendarAllowed: boolean, message: string, remedy: (event: Event) => void) {
  const connectors = connectorFixtures.map(item => item.id === 'calendar' && calendarAllowed
    ? { ...item, state: 'ready' as const, reason: 'Sample read-only access is on for Dispatch Room.', remedy: undefined }
    : item);
  const items = connectors.map(item => ({
    id: item.id, name: item.capability, status: item.state, reason: item.reason, group: item.source,
    ...(item.remedy && { remedy: item.remedy }),
  }));
  return html`<section aria-labelledby="workday-connectors-title" class="workday-connectors">
    <h2 id="workday-connectors-title" tabindex="-1">Connections</h2>
    <ul class="workday-sources">
      ${connectors.map(item => html`<li>
        <aui-list-row .title=${item.source} .meta=${item.account}></aui-list-row>
        <aui-badge variant="outline" .label=${labels[item.state]}></aui-badge>
      </li>`)}
    </ul>
    <h3>Access by capability</h3>
    <p id="workday-connection-receipt" role="status" tabindex="-1">${message}</p>
    <aui-capability-checklist label="Dispatch account capabilities" .items=${items}
      @aui-remedy=${remedy}></aui-capability-checklist>
  </section>`;
}
