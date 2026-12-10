import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { z } from 'zod';
import { SURFACE_STATES, type SurfaceState } from '../../states.js';
import { stateStyles } from '../../state-styles.js';
import { renderArrivingLayout, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import styles from './field-group.css?inline';

const STATE_COPY = {
  ready: { title: 'Field group' },
  loading: { title: 'Preparing these fields' },
  streaming: { title: 'More fields are arriving' },
  empty: { title: 'There are no fields in this group', action: 'Review the form' },
  error: { title: 'Could not show this field group', action: 'Review the group definition' },
  offline: { title: 'Showing the last field group received', action: 'Reconnect' },
} as const satisfies SurfaceStateCopy;

@customElement('aui-field-group')
export class FieldGroup extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor legend = '';
  @property({ type: String }) accessor hint = '';
  @property({ type: String }) accessor error = '';

  protected override get stateKind(): SurfaceState {
    return this.requireNonBlank(super.stateKind, this.legend ?? '');
  }

  protected override renderReady(): TemplateResult {
    const hint = (this.hint ?? '').trim();
    const error = (this.error ?? '').trim();
    const describedBy = [hint && 'group-hint', error && 'group-error'].filter(Boolean).join(' ');
    return html`
      <fieldset part="root" aria-describedby=${describedBy || nothing}>
        <legend part="legend" dir="auto">${this.legend}</legend>
        ${hint ? html`<p id="group-hint" class="hint" part="hint" dir="auto">${hint}</p>` : nothing}
        ${error ? html`<p id="group-error" class="error" part="error" dir="auto">${error}</p>` : nothing}
        <div class="fields" part="fields"><slot></slot></div>
      </fieldset>
    `;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderStateView(kind: SurfaceState): TemplateResult {
    if (kind === 'loading' || kind === 'streaming') {
      return renderArrivingLayout(kind, this.renderReady(), this.renderStateBlock(kind));
    }
    return super.renderStateView(kind);
  }

  protected override get keepsContentWhenOffline(): boolean {
    return Boolean((this.legend ?? '').trim());
  }
}

export const FieldGroupEntry = defineComponent({
  name: 'FieldGroup',
  tagName: 'aui-field-group',
  description: 'Group related form controls under a native fieldset and legend. Add one shared hint or a correction that applies to the whole group. Project existing controls or Field elements. Keep values and validation in the host.',
  props: z.object({
    legend: z.string().trim().min(1).describe('Name of the related controls, such as Delivery window.'),
    hint: z.string().optional().describe('Instructions shared by the group.'),
    error: z.string().optional().describe('A correction for a constraint that spans the group, such as date order.'),
    state: z.enum(SURFACE_STATES).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'legend', kind: 'string' },
    { name: 'hint', kind: 'string' },
    { name: 'error', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'legend', 'hint', 'error', 'fields', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { legend: 'Delivery window', hint: 'Use local times at the delivery address.', state: 'ready' } },
  render: ({ props, children }) => html`
    <aui-field-group
      .legend=${props.legend}
      .hint=${props.hint ?? ''}
      .error=${props.error ?? ''}
      .state=${props.state}
    >${children('children')}</aui-field-group>
  `,
});

registerComponent(FieldGroupEntry);
