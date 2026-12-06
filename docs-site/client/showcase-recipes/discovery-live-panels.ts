import { html } from 'lit';
import '../../../packages/core/dist/components/choice-row/choice-row.js';
import '../../../packages/core/dist/components/list-row/list-row.js';
import '../../../packages/core/dist/components/source-chips/source-chips.js';
import '../../../packages/core/dist/components/transcript-viewer/transcript-viewer.js';
import { discoveryContext } from '../../../examples/mcp-workspace/discovery.mjs';
import { interviewMentions, interviewOffset, interviewSource, interviewTurns } from '../../../examples/mcp-workspace/discovery-session.mjs';
import { eventText } from './workspace-browser.ts';

type Turn = (typeof interviewTurns)[number];

const questions = discoveryContext.questions.map((label, index) => ({
  label,
  id: 'question-' + (index + 1),
  answer: [6, 18][index],
}));

export function liveQuestions(active: string, elapsed: number, choose: (id: string) => void) {
  const options = questions.map(question => ({
    value: question.id,
    label: question.label,
    description: question.answer <= elapsed ? 'Answer captured' : question.id === active ? 'Current question' : 'Upcoming',
  }));
  return html`<section class="discovery-live-rail" slot="primary" aria-labelledby="discovery-question-heading">
    <h2 id="discovery-question-heading">Questions</h2>
    <aui-choice-row .options=${options} .value=${active} label="Interview questions"
      @aui-choice-change=${(event: Event) => choose(eventText(event, 'value'))}></aui-choice-row>
  </section>`;
}

export function liveTranscript(turns: readonly Turn[], viewed: string, seek: (id: string) => void) {
  const latest = turns.at(-1);
  const current = turns.find(turn => turn.id === viewed) ?? latest;
  return html`<section class="discovery-live-transcript" slot="secondary" aria-labelledby="discovery-transcript-heading">
    <div class="discovery-transcript-header">
      <h2 id="discovery-transcript-heading">Transcript</h2>
      <p class="muted">${interviewSource}</p>
    </div>
    ${latest ? html`
      <p class="discovery-latest">Latest · ${latest.speaker} · ${interviewOffset(latest.start)}</p>
      <aui-transcript-viewer id="discovery-transcript" label="Returns interview transcript"
        .turns=${turns} .currentTime=${current?.start ?? -1}
        @aui-transcript-viewer-seek-requested=${(event: Event) => seek(eventText(event, 'turnId'))}></aui-transcript-viewer>
    ` : html`<p class="muted">Start the sample to see the first transcript turn.</p>`}
  </section>`;
}

type Mentions = {
  turns: readonly Turn[];
  viewed: string;
  select: (id: string) => void;
};

export function liveMentions({ turns, viewed, select }: Mentions) {
  const mentions = interviewMentions.filter(mention => turns.includes(mention.turn));
  const sources = mentions.map(({ id, label, turn }) => ({
    id, label, kind: 'Transcript',
    note: interviewOffset(turn.start),
    url: '#discovery-transcript',
  }));
  function openSource(event: Event) {
    const id = eventText(event, 'id');
    const mention = mentions.find(item => item.id === id);
    if (mention) select(mention.turn.id);
  }
  return html`<section class="discovery-live-mentions" aria-labelledby="discovery-mentions-heading">
    <h2 id="discovery-mentions-heading">Heard mentions</h2>
    ${mentions.length ? html`
      <aui-source-chips .sources=${sources} label="Jump to a mention" @aui-source-activated=${openSource}></aui-source-chips>
      <div class="discovery-mention-list">
        ${mentions.map(({ label, note, turn }) => html`<aui-list-row .title=${label} .snippet=${note}
          .time=${interviewOffset(turn.start)} .meta=${turn.speaker} .selected=${viewed === turn.id}
          @aui-list-row-activated=${() => select(turn.id)}></aui-list-row>`)}
      </div>
    ` : html`<p class="muted">Mentions appear as their transcript turns arrive.</p>`}
  </section>`;
}
