import { html, nothing, render } from 'lit';
import { Breadcrumb } from '../../../packages/core/dist/components/breadcrumb/breadcrumb.js';
import { ConversationMap, type ConversationTurn } from '../../../packages/core/dist/components/conversation-map/conversation-map.js';
import '../../../packages/core/dist/components/tabs/tabs.js';
import { showHandoff } from './conversation-review-activity.js';

const replies = {
  dispatch: [
    'Keep the west dock closed until the west ramp is inspected.',
    'Keep the west dock closed until Casey signs the inspection for ramp R2. It is in bay 2.',
    'The west dock stays closed. Ask Casey to sign the inspection for ramp R2 in bay 2, then record the time in the shift log.',
  ],
  followup: [
    'If Casey is off shift, give the ramp R2 inspection to the safety lead. Leave the west dock closed.',
    'Assign ramp R2 to the safety lead at shift change and list the missing inspection sign-off.',
    'Record ramp R2 as held for inspection. Ask the safety lead to confirm a reviewer before the next dispatch.',
  ],
} satisfies Record<string, [string, ...string[]]>;
type Branch = keyof typeof replies;
type History = { selected: number; visibleCount: number };
const branchLabels = { dispatch: 'Dispatch', followup: 'Follow-up' } satisfies Record<Branch, string>;
const turns: ConversationTurn[] = [
  { id: 'question', kind: 'question', title: 'Can the west dock reopen?', at: '09:40' },
  { id: 'answer', kind: 'answer', title: 'Dispatch replies', at: '09:43' },
  { id: 'handoff', kind: 'action-applied', title: 'Safety review handoff', at: '09:44' },
];

function boundedRevision(value: string | null, branch: Branch): number {
  const requested = Number(value);
  return Number.isInteger(requested) && requested >= 1 ? Math.min(requested, replies[branch].length) : 1;
}

function eventValue(event: Event, key: 'id' | 'turnId'): string {
  if (!(event instanceof CustomEvent)) return '';
  const candidate = event.detail?.[key];
  return typeof candidate === 'string' ? candidate : '';
}

function mount(): void {
  const trail = document.querySelector('aui-breadcrumb');
  const map = document.querySelector('aui-conversation-map');
  const panel = document.getElementById('review-revisions');
  const heading = document.getElementById('answer-heading');
  const handoff = document.getElementById('review-handoff-title');
  const detail = document.getElementById('review-agent-details');
  const status = document.getElementById('review-status');
  const fallback = document.getElementById('review-copy');
  const manual = document.getElementById('review-manual-copy');
  if (!(trail instanceof Breadcrumb) || !(map instanceof ConversationMap) || !(manual instanceof HTMLTextAreaElement)
    || !panel || !heading || !handoff || !detail || !status || !fallback) return;

  const params = new URLSearchParams(location.search);
  let branch: Branch = params.get('branch') === 'followup' ? 'followup' : 'dispatch';
  const initial = boundedRevision(params.get('revision'), branch);
  const origin = boundedRevision(params.get('from'), 'dispatch');
  const history: Record<Branch, History> = {
    dispatch: { selected: branch === 'followup' ? origin : 2, visibleCount: Math.max(2, origin) },
    followup: { selected: 1, visibleCount: 0 },
  };
  history[branch] = { selected: initial, visibleCount: Math.max(initial, history[branch].visibleCount) };
  if (!params.has('revision') && branch === 'dispatch') history.dispatch.selected = 2;
  let forkSource = origin;
  let working = false;
  const feedback = new Map<string, 'helpful' | 'needs-work'>();

  const notify = (message: string) => { status.textContent = message; };

  const selectBranch = (next: Branch) => {
    if (branch === next || history[next].visibleCount === 0) return;
    branch = next;
    paint();
    notify(`${branchLabels[next]} branch, revision ${history[next].selected}.`);
  };

  const fork = () => {
    if (history.followup.visibleCount === 0) {
      forkSource = history.dispatch.selected;
      history.followup.visibleCount = 1;
    }
    selectBranch('followup');
    heading.focus();
  };

  const retry = () => {
    const requestedBranch = branch;
    const current = history[requestedBranch];
    if (working || current.visibleCount >= replies[requestedBranch].length) return;
    working = true;
    notify('Preparing a sample revision…');
    paint();
    window.setTimeout(() => {
      current.selected = ++current.visibleCount;
      working = false;
      paint();
      notify(`${branchLabels[requestedBranch]} revision ${current.selected} is ready.`);
    }, 450);
  };

  const copy = async (content: string, message: string) => {
    try {
      await navigator.clipboard.writeText(content);
      fallback.hidden = true;
      notify(message);
    } catch {
      fallback.hidden = false;
      manual.value = content;
      manual.focus();
      manual.select();
      notify('Select and copy the text below.');
    }
  };

  const share = () => {
    const url = new URL(location.href);
    url.search = new URLSearchParams({
      branch, revision: String(history[branch].selected), from: String(forkSource),
    }).toString();
    void copy(url.href, 'Link to this revision copied.');
  };

  const rate = (key: string, result: 'helpful' | 'needs-work') => {
    feedback.set(key, result);
    paint();
    notify(result === 'helpful' ? 'Marked this sample revision helpful.' : 'Marked this sample revision as needing work.');
  };

  const paint = () => {
    const { selected, visibleCount } = history[branch];
    const text = replies[branch][selected - 1];
    const prior = selected > 1 ? replies[branch][selected - 2] : undefined;
    const key = `${branch}/${selected}`;
    const tabs = Array.from({ length: visibleCount }, (_, i) => ({ id: String(i + 1), label: `Revision ${i + 1}` }));
    trail.items = branch === 'dispatch'
      ? [{ id: 'dispatch', label: 'Dispatch' }]
      : [{ id: 'dispatch', label: 'Dispatch' }, { id: 'followup', label: 'Follow-up' }];
    const selectedBranch = branch;
    render(html`
      ${history.followup.visibleCount ? html`
        <div class="handoff-context">
          <label for="review-branch">Branch</label>
          <select id="review-branch" @change=${(event: Event) => {
            if (event.target instanceof HTMLSelectElement) selectBranch(event.target.value === 'followup' ? 'followup' : 'dispatch');
          }}>
            <option value="dispatch">Dispatch</option>
            <option value="followup">Follow-up</option>
          </select>
        </div>` : nothing}
      <aui-tabs .tabs=${tabs} .current=${String(selected)} @aui-tab-selected=${(event: Event) => {
        const id = Number(eventValue(event, 'id'));
        if (id >= 1 && id <= visibleCount) { history[selectedBranch].selected = id; paint(); }
      }}>
        <article class="review-revision" aria-label=${`${branchLabels[branch]} revision ${selected}`}>
          <p>${text}</p>
          ${branch === 'followup' ? html`<p class="muted">Forked from Dispatch revision ${forkSource}.</p>` : nothing}
          ${prior ? html`<details>
            <summary>Compare with revision ${selected - 1}</summary>
            <blockquote>${prior}</blockquote>
          </details>` : nothing}
          <div class="handoff-actions" role="group" aria-label="Actions for this revision">
            <button type="button" @click=${() => { void copy(text, 'Reply copied.'); }}>Copy reply</button>
            <button type="button" @click=${share}>Copy link</button>
            <button type="button" aria-disabled=${String(working || visibleCount >= replies[branch].length)} @click=${retry}>Regenerate sample</button>
            ${branch === 'dispatch' ? html`<button type="button" @click=${fork}>${history.followup.visibleCount ? 'Open follow-up branch' : 'Fork reply'}</button>` : nothing}
          </div>
          <div class="handoff-actions" role="group" aria-label="Feedback on this revision">
            <button type="button" aria-pressed=${String(feedback.get(key) === 'helpful')} @click=${() => rate(key, 'helpful')}>Helpful</button>
            <button type="button" aria-pressed=${String(feedback.get(key) === 'needs-work')} @click=${() => rate(key, 'needs-work')}>Needs work</button>
          </div>
        </article>
      </aui-tabs>
    `, panel);
    const branchSelect = panel.querySelector('select');
    if (branchSelect) branchSelect.value = selectedBranch;
  };

  heading.tabIndex = -1;
  map.turns = turns;
  map.current = 'answer';
  map.addEventListener('aui-jump', event => {
    const turn = eventValue(event, 'turnId');
    const target = turn === 'handoff' ? handoff : heading;
    map.current = turn;
    target.focus();
  });
  trail.addEventListener('aui-breadcrumb-item-activated', event => {
    if (eventValue(event, 'id') === 'dispatch') { selectBranch('dispatch'); heading.focus(); }
  });
  showHandoff(detail);
  paint();
}

mount();
