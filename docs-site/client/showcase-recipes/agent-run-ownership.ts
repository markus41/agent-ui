import { html, nothing, render } from 'lit';
import '../../../packages/core/dist/components/user-card/user-card.js';
import '../../../packages/core/dist/components/state-panel/state-panel.js';
import { type DecisionEntry } from '../../../packages/core/dist/components/decision-log/decision-log.js';
import '../../../packages/core/dist/components/decision-log/decision-log.js';
import { focusControl } from './workspace-browser.ts';
import { agentRun } from '../../../examples/mcp-workspace/agent-operations-views.mjs';
import { acknowledgeHandoff, proposeHandoff, reassignExpiredLease, type HandoffProposal,
  type RunLease, type RunOwner } from './agent-lease.ts';

const format = new Intl.DateTimeFormat('en-GB', {
  hourCycle: 'h23', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
});
const timeLabel = (instant: number) => format.format(instant) + ' UTC';

export function mountOwnership(overview: HTMLElement, root: HTMLElement) {
  let now = Date.parse(agentRun.sampleTime);
  let lease: RunLease = { owner: agentRun.owner, expiresAt: Date.parse(agentRun.leaseUntil), revision: 1 };
  let previous: RunOwner = agentRun.previous;
  let proposal: HandoffProposal | undefined;
  let feedback = '';
  let conflict = '';
  const log: DecisionEntry[] = [];

  function record(text: string, status: DecisionEntry['status'], decidedBy: string) {
    log.unshift({ id: 'ownership-' + log.length, text, status, at: new Date(now).toISOString(), decidedBy });
  }

  function propose() {
    if (proposal) return;
    proposal = proposeHandoff(lease, agentRun.receiver, now);
    if (!proposal) return;
    conflict = '';
    feedback = 'Handoff proposed to ' + proposal.receiver.name + '. Current ownership stays with ' + lease.owner.name + '.';
    paint();
  }

  function acknowledge() {
    if (!proposal) return;
    const result = acknowledgeHandoff(lease, proposal, now);
    if (result.kind === 'accepted') {
      previous = result.receipt.previousOwner;
      lease = result.lease;
      proposal = undefined;
      conflict = '';
      feedback = lease.owner.name + ' acknowledged the handoff and now owns the run.';
      record(feedback, 'agreed', lease.owner.name);
    } else if (result.kind === 'expired') {
      conflict = 'Lease ' + lease.revision + ' expired. Assign the on-call reviewer before accepting another handoff.';
    } else {
      conflict = 'The request used lease ' + proposal.expectedRevision + '. ' + lease.owner.name +
        ' already holds lease ' + lease.revision + '. The handoff was rejected.';
      proposal = undefined;
      feedback = conflict;
      record(conflict, 'superseded', 'Sample host');
    }
    paint();
    if (!proposal) focusControl(root, 'agent-lease-result');
  }

  function expire() {
    if (now >= lease.expiresAt) return;
    now = lease.expiresAt;
    feedback = 'Lease ' + lease.revision + ' expired at ' + timeLabel(now) + '.';
    paint();
  }

  function reassign() {
    const next = reassignExpiredLease(lease, agentRun.recovery, now);
    if (next === lease) return;
    previous = lease.owner;
    lease = next;
    conflict = '';
    feedback = lease.owner.name + ' took ownership at lease ' + lease.revision + '.';
    record(feedback, 'agreed', lease.owner.name);
    paint();
  }

  function paint() {
    const expired = now >= lease.expiresAt;
    const status = expired ? 'Lease expired' : 'Lease active';
    render(html`<aui-record-header record-title=${agentRun.title} meta=${agentRun.repository + ' · ' + lease.owner.name}
      status-label=${status} heading-level="2"></aui-record-header>`, overview);

    const fields = [
      { id: 'owner', path: 'Active owner', value: expired ? 'Unassigned · expired' : lease.owner.name },
      { id: 'previous', path: 'Previous owner', value: previous.name },
      { id: 'expires', path: 'Expires', value: timeLabel(lease.expiresAt) },
      { id: 'revision', path: 'Lease revision', value: String(lease.revision), conflict: Boolean(conflict) },
      { id: 'clock', path: 'Sample time', value: timeLabel(now) },
    ];
    render(html`<section class="agent-ownership" aria-labelledby="agent-ownership-title">
      <div class="agent-ownership-controls">
        <h2 id="agent-ownership-title">Run ownership</h2>
        <aui-user-card name=${lease.owner.name}></aui-user-card>
        <p class="muted">${expired ? 'Most recent owner' : 'Current owner'}</p>
        <aui-state-panel label="Run lease" .fields=${fields} conflict=${conflict}></aui-state-panel>
        <div class="workday-actions">
          <button aria-disabled=${Boolean(proposal) || expired || lease.owner.id === agentRun.receiver.id} @click=${propose}>
            Propose handoff to ${agentRun.receiver.name}
          </button>
          ${proposal ? html`<button class="primary" @click=${acknowledge}>Acknowledge handoff</button>` : nothing}
        </div>
        ${proposal ? html`<p>Waiting for ${proposal.receiver.name} to acknowledge lease ${proposal.expectedRevision}.</p>` : nothing}
        <p class="agent-board-feedback" id="agent-lease-result" tabindex="-1" role="status">${feedback}</p>
        <details class="agent-simulation">
          <summary>Simulate lease expiry</summary>
          <div class="workday-actions">
            <button aria-disabled=${expired} @click=${expire}>Advance to lease expiry</button>
            <button aria-disabled=${!expired} @click=${reassign}>Assign on-call reviewer</button>
          </div>
        </details>
      </div>
      <div class="agent-ownership-history">
        <h2>Ownership history</h2>
        ${log.length ? html`<aui-decision-log label="Ownership decisions" time-zone="UTC" .decisions=${[...log]} newest-first></aui-decision-log>`
          : html`<p class="muted">${previous.name} handed the run to ${lease.owner.name}. New acknowledgements appear here.</p>`}
      </div>
    </section>`, root);
  }

  paint();
}
