import { html } from 'lit';
import '../../../packages/core/dist/components/field/field.js';
import '../../../packages/core/dist/components/capability-checklist/capability-checklist.js';
import '../../../packages/core/dist/components/banner/banner.js';
import { discoveryServices, setupChoices } from '../../../examples/mcp-workspace/discovery.mjs';
import type { Service, Setup, SetupField } from './discovery-state.ts';

const fields: SetupField[] = ['model', 'audio', 'calendar', 'methodology'];

export function setupPanel(
  setup: Setup,
  offline: ReadonlySet<Service>,
  select: (field: SetupField, value: string) => void,
  useSample: () => void,
) {
  const items = discoveryServices.map(service => {
    const unavailable = offline.has(service.id);
    return {
      id: service.id, name: service.label, status: unavailable ? 'unavailable' : 'ready',
      reason: unavailable ? service.detail : 'Available in the sample.',
      remedy: unavailable ? { action: service.id, label: service.recovery } : undefined,
    };
  });
  return html`<section class="discovery-panel" aria-labelledby="discovery-step-heading">
    <header><h2 id="discovery-step-heading" tabindex="-1">Choose your setup</h2>
      <p>Choose each service or start with the local sample.</p></header>
    <button type="button" @click=${useSample}>Use local sample settings</button>
    <div class="discovery-fields">
      ${fields.map(key => html`<aui-field label=${setupChoices[key].label}>
        <select aria-label=${setupChoices[key].label} .value=${setup[key]}
          @change=${(event: Event) => {
            if (event.currentTarget instanceof HTMLSelectElement) select(key, event.currentTarget.value);
          }}>
          ${setupChoices[key].options.map(choice => html`<option value=${choice.value} ?selected=${choice.value === setup[key]}>${choice.label}</option>`)}
        </select>
      </aui-field>`)}
    </div>
    <details class="discovery-capabilities">
      <summary>Check service availability</summary>
      <aui-capability-checklist label="Sample service availability" .items=${items}
        @aui-remedy=${(event: Event) => {
          if (!(event instanceof CustomEvent)) return;
          const service = discoveryServices.find(item => item.id === event.detail?.action && offline.has(item.id));
          if (service) select(service.field, service.value);
        }}></aui-capability-checklist>
    </details>
  </section>`;
}

export function serviceControls(
  offline: ReadonlySet<Service>,
  setService: (id: Service, down: boolean) => void,
  recover: (id: Service) => void,
) {
  return html`<section aria-label="Sample service simulator" class="discovery-service-panel">
    <details><summary>Simulate unavailable services</summary>
      <div class="discovery-service-choices">
        ${discoveryServices.map(service => html`<label>
          <input type="checkbox" .checked=${offline.has(service.id)}
            @change=${(event: Event) => {
              if (event.currentTarget instanceof HTMLInputElement) setService(service.id, event.currentTarget.checked);
            }}> ${service.label} unavailable
        </label>`)}
      </div>
    </details>
    ${discoveryServices.filter(service => offline.has(service.id)).map(service => html`
      <aui-banner tone="warning" .message=${service.detail} .actionLabel=${service.recovery}
        @aui-banner-action-activated=${() => recover(service.id)}></aui-banner>`)}
  </section>`;
}
