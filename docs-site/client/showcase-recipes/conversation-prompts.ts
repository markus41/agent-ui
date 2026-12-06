import { html, nothing, render } from 'lit';
import { QuickPromptChips, type QuickPromptChip } from '../../../packages/core/dist/components/quick-prompt-chips/quick-prompt-chips.js';

type WorkArea = 'west dock' | 'north gate';

function prompts(area: WorkArea): QuickPromptChip[] {
  return [
    { key: 'open-checks', label: 'List open checks', steps: [
      { label: 'List open checks', prompt: `List the open safety checks for the ${area}.` },
    ] },
    { key: 'shift-plan', label: 'Plan a shift handoff', steps: [
      { label: 'Summarize the log', prompt: `Summarize today's ${area} log in three bullets.` },
      { label: 'Assign the open work', prompt: `List the ${area} checks and who should confirm each one.` },
    ] },
    { key: 'ask-supervisor', label: 'Ask the shift lead', steps: [
      { label: 'Ask the shift lead', prompt: `Ask the shift lead who can reopen the ${area}.` },
    ] },
  ];
}

export function mountPrompts(insert: (text: string) => boolean): void {
  const chips = document.querySelector('aui-quick-prompt-chips');
  const context = document.querySelector('#handoff-area');
  const output = document.getElementById('handoff-prompt');
  if (!(chips instanceof QuickPromptChips) || !(context instanceof HTMLSelectElement) || !output) return;

  let prepared: QuickPromptChip | undefined;
  let index = 0;

  const chooseArea = () => {
    chips.chips = prompts(context.value === 'north gate' ? 'north gate' : 'west dock');
    prepared = undefined;
    render(nothing, output);
  };

  const showSteps = () => {
    if (!prepared) return;
    const { steps } = prepared;
    const step = steps[index];
    render(html`
      <ol class="handoff-steps" aria-label="Prompt steps">
        ${steps.map((item, position) => html`
          <li aria-current=${position === index ? 'step' : nothing}>
            ${item.label}<p>${item.prompt}</p>
          </li>
        `)}
      </ol>
      ${step ? html`<button type="button" @click=${insertStep}>${steps.length > 1 ? 'Insert next step' : 'Insert prompt'}</button>`
        : html`<p role="status">All steps added to the draft.</p>`}
    `, output);
  };

  const insertStep = () => {
    const step = prepared?.steps[index];
    if (!step || !insert(step.prompt + '\n')) return;
    index++;
    showSteps();
  };

  chips.addEventListener('aui-quick-prompt-activated', event => {
    if (!(event instanceof CustomEvent)) return;
    prepared = chips.chips.find(chip => chip.key === event.detail?.key);
    index = 0;
    showSteps();
  });
  context.addEventListener('change', chooseArea);
  chooseArea();
}
