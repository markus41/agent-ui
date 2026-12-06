import { html, render } from 'lit';
import '../../../packages/core/dist/components/activity-line/activity-line.js';
import '../../../packages/core/dist/components/interrupt-prompt/interrupt-prompt.js';
import '../../../packages/core/dist/components/suggested-actions/suggested-actions.js';

const owners = [
  { id: 'casey', label: 'Casey', description: 'On duty for the current shift.' },
  { id: 'safety', label: 'Safety lead', description: 'Receives the next shift’s review.' },
] as const;
const followup = [{ key: 'review-note', label: 'Return to transcript', prompt: 'Return to the saved transcript draft.' }];
type OwnerId = (typeof owners)[number]['id'];
type Run = {
  id: string; text: string;
  state: { kind: 'waiting'; owner?: OwnerId } | { kind: 'complete'; owner: OwnerId } | { kind: 'stopped' };
};

function selection(event: Event, run: Run) {
  if (!(event instanceof CustomEvent) || event.detail?.promptId !== run.id) return;
  return owners.find(owner => owner.id === event.detail.id || owner.id === event.detail.selected)?.id;
}

export function mountHandoffRun() {
  const container = document.getElementById('voice-run-content');
  const status = document.getElementById('voice-run-status');
  const heading = document.getElementById('voice-run-heading');
  const transcript = document.getElementById('voice-text');
  if (!container || !status || !heading || !transcript) return;
  let sequence = 0;

  function paint(run: Run) {
    const state = run.state;
    if (state.kind === 'waiting') {
      render(html`
        <aui-activity-line activity="Reviewed the shift note" phase="succeeded"></aui-activity-line>
        <p>${run.text}</p>
        <aui-interrupt-prompt
          .promptId=${run.id}
          question="Who should confirm the inspection?"
          context="The run will use the saved shift note and wait here for the assignment."
          .choices=${owners} .selected=${state.owner ?? ''} .canSubmit=${state.owner !== undefined}
          .submitLabel=${'Resume handoff'} .cancelLabel=${'Stop run'}
          @aui-interrupt-choice-requested=${(event: Event) => {
            const owner = selection(event, run);
            if (owner) { run.state = { kind: 'waiting', owner }; paint(run); }
          }}
          @aui-interrupt-submit-requested=${(event: Event) => {
            const owner = selection(event, run);
            if (owner && owner === state.owner) finish(run, { kind: 'complete', owner });
          }}
          @aui-interrupt-cancel-requested=${(event: Event) => {
            if (event instanceof CustomEvent && event.detail?.promptId === run.id) finish(run, { kind: 'stopped' });
          }}
        ></aui-interrupt-prompt>
      `, container);
    } else {
      const owner = state.kind === 'complete' ? owners.find(entry => entry.id === state.owner)?.label : undefined;
      render(html`
        <aui-activity-line activity="Reviewed the shift note" phase="succeeded"></aui-activity-line>
        <p>${run.text}</p>
        ${owner ? html`<p>Ask ${owner} to confirm the inspection and record the result in the shift log.</p>` : ''}
        <aui-suggested-actions .suggestions=${followup}
          @aui-suggested-action-pressed=${() => transcript.focus()}></aui-suggested-actions>
      `, container);
    }
  }

  function finish(run: Run, state: Exclude<Run['state'], { kind: 'waiting' }>) {
    run.state = state;
    status.textContent = `${run.id} ${state.kind === 'complete' ? 'resumed and complete.' : 'stopped. The reviewed note is still available.'}`;
    paint(run);
    heading.focus();
  }

  return (text: string) => {
    const run: Run = { id: `Handoff ${++sequence}`, text, state: { kind: 'waiting' } };
    status.textContent = `${run.id} is paused for an assignment.`;
    paint(run);
    heading.focus();
  };
}
