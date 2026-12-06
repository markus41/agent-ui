import { esc, jsonScript } from './html.mts';
import { example } from './pages.mts';
import { characters } from './conversation-scenes.mts';
import { importSpecifier } from '../../packages/core/src/mcp-server/catalog-document.ts';

const scenes = [
  {
    name: 'WorkItemCard',
    props: {
      label: 'Finance task', title: 'Reconcile April invoices', statusLabel: 'Awaiting review',
      facts: [
        { id: 'queue', label: 'Queue', value: 'Accounts payable' },
        { id: 'owner', label: 'Owner', value: 'Finance operations' },
        { id: 'due', label: 'Due', value: 'Friday' },
        { id: 'volume', label: 'Open items', value: '12 invoices' },
      ],
      note: 'Match each invoice to its purchase order and check the tax totals.',
      unavailableFields: [], actionLabel: 'View task details',
    },
    footer: `<details data-showcase-source hidden><summary>Task details</summary><p>Accounts payable · April reconciliation</p><p>Review duplicate vendor references before marking the queue complete.</p></details>`,
  },
  {
    name: 'StatTile',
    props: {
      label: 'On-time dispatch', value: 96.8, unit: '%', delta: -2.4,
      caption: 'Compared with last week', trend: [99.2, 98.6, 98.9, 97.8, 96.8],
    },
    footer: '',
  },
  {
    name: 'EmptyState',
    props: {
      title: 'No saved views', detail: 'Save your filters to return to the same results later.', actionLabel: 'Create a view',
    },
    footer: `<p class="showcase-feedback" data-showcase-feedback role="status"></p>
      <dialog class="showcase-dialog" data-showcase-view aria-labelledby="view-heading">
        <form method="dialog">
          <h3 id="view-heading">Create a view</h3>
          <label>View name <input name="viewName" maxlength="80" required autofocus></label>
          <div class="showcase-dialog-actions"><button value="cancel" formnovalidate>Cancel</button><button value="save">Save view</button></div>
        </form>
      </dialog>`,
  },
];

const galleryProps = {
  ListRow: {
    title: 'April warehouse delivery', time: '10:20 AM', datetime: '2026-04-21T10:20:00Z',
    snippet: 'Packing slips and carrier confirmation are ready for review.',
    meta: 'Distribution · Dock 3', rowState: 'Ready to review', selected: false,
    actions: [{ id: 'pin', label: 'Pin' }, { id: 'rename', label: 'Rename' }],
  },
  TextInput: { label: 'Workspace address', value: 'dispatch-review' },
  RecordHeader: { title: 'April warehouse delivery', meta: 'Distribution · Dock 3' },
};

const launchers = {
  Menu: 'Show actions', CommandPalette: 'Search and commands', Dialog: 'Rename workspace',
  Drawer: 'Show filters', Canvas: 'View revenue by month', Popover: 'Filter by owner',
};

function previewFor(entry, scene) {
  return {
    ...entry.previewProps, ...galleryProps[entry.name], ...scene?.props,
    ...(launchers[entry.name] ? { open: false } : {}),
  };
}

const wideComponents = new Set([
  'AppHost', 'ChannelMessagePreview', 'MessageThread', 'Transcript', 'ConversationMap',
  'SurfaceShell', 'Grid', 'SimpleGrid', 'SplitShell', 'ResizeHandle', 'TreeView',
  'DataGrid', 'MembersTable', 'RecordList', 'WorkItemCard', 'Kanban', 'Chart', 'ScheduleGrid',
  'Clipboard', 'DeckBuilder', 'DocumentBuilder', 'WorkbookBuilder', 'RenderedPageViewer',
  'ChangePreview', 'DiffView', 'InspectionSummary', 'TranscriptViewer',
  'AgentForm', 'RecordEditor', 'TaskEditor', 'AvailabilityPicker',
]);

const familyHref = (category) => `./showcase-${category.id}.html`;

function showcaseCard(entry, catalogId, scene) {
  const id = entry.tagName.slice(4);
  const launcher = launchers[entry.name];
  const previewProps = previewFor(entry, scene);
  const options = { catalogId, compact: true, showEvents: !scene, launcher, state: previewProps.state };
  return `<section class="showcase-card${wideComponents.has(entry.name) ? ' showcase-wide' : ''}" id="${esc(id)}" aria-labelledby="${esc(id)}-title">
    <h2 id="${esc(id)}-title">${esc(entry.name)}</h2>
    ${example({ ...entry, previewProps }, options)}
    ${scene?.footer ?? ''}
  </section>`;
}

function familyIndex(entries) {
  return `<details class="showcase-index"><summary>Find a component in this group</summary><ul>
    ${entries.map(entry => `<li><a href="#${esc(entry.tagName.slice(4))}">${esc(entry.name)}</a></li>`).join('')}
  </ul></details>`;
}

export function showcasePage(model, category = undefined) {
  const title = category?.label ?? 'Live components';
  const entries = category ? category.members.map(name => category.components.find(entry => entry.name === name)) : scenes.map(scene => {
    const entry = model.components.find(component => component.name === scene.name);
    if (!entry?.hasCuratedPreview) throw new Error(`Showcase needs a registered ${scene.name} preview.`);
    return entry;
  });
  const cards = entries.map(entry => showcaseCard(entry, model.catalogId, scenes.find(scene => scene.name === entry.name)));
  const nav = model.categories.map(family =>
    `<a href="${familyHref(family)}"${family === category ? ' aria-current="page"' : ''}>${esc(family.label)}</a>`,
  ).join('');
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Agent UI Kit</title>
<link rel="stylesheet" href="./assets/root.css">
<link rel="stylesheet" href="./assets/docs.css">
<link rel="stylesheet" href="./assets/showcase.css">
<script defer src="./assets/docs.js"></script>
</head>
<body class="showcase" data-component-showcase>
<a class="skip-nav" href="#components">Skip to components</a>
<header class="showcase-header">
  <div class="showcase-header-inner">
    <a class="showcase-brand" href="./showcase.html">Agent UI Kit</a>
    <a href="./generative-ui.html">Try a conversation</a>
    <a class="showcase-catalog" href="./playground.html">Playground</a>
    <a href="../docs/components/using-components.html" class="showcase-catalog">Get started</a>
    <select class="showcase-theme" data-theme-select aria-label="Theme">
      <option value="dark">Dark</option><option value="truedark">True dark</option><option value="light">Light</option>
    </select>
  </div>
</header>
<main class="showcase-main" id="components" tabindex="-1">
  <h1>${esc(title)}</h1>
  ${category ? '' : '<p><a href="./recipes/">Working examples</a></p>'}
  <nav class="showcase-families" aria-label="Component families">${nav}</nav>
  ${category ? familyIndex(entries) : ''}
  <div class="showcase-grid">${cards.join('')}</div>
</main>
</body>
</html>`;
}

export function conversationPage(model) {
  const entries = model.components.map(entry => ({
    name: entry.name, tagName: entry.tagName, description: entry.description,
    componentImport: importSpecifier(entry),
    previewProps: previewFor(entry, scenes.find(scene => scene.name === entry.name)),
    acceptsChildren: Boolean(entry.acceptsChildren), attributes: entry.attributes ?? {},
    events: entry.events.map(event => event.browserName), controls: entry.controls,
    launcher: launchers[entry.name], compact: true,
  }));
  const groups = model.categories.map(category => `<optgroup label="${esc(category.label)}">${category.components.map(entry =>
    `<option value="${esc(entry.name)}"${entry.name === 'Chart' ? ' selected' : ''}>${esc(entry.name)}</option>`,
  ).join('')}</optgroup>`).join('');
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Generative UI Components</title>
<link rel="stylesheet" href="./assets/root.css">
<link rel="stylesheet" href="./assets/docs.css">
<link rel="stylesheet" href="./assets/showcase.css">
<link rel="stylesheet" href="./assets/conversation.css">
<script defer src="./assets/conversation.js"></script>
</head>
<body data-component-showcase data-conversation data-demo-initial="Chart">
<main class="conversation" data-scene="tony">
  <h1 class="conversation-heading">Generative UI Components</h1>
  <fieldset class="conversation-characters" data-character>
    <legend class="conversation-heading">Choose a character</legend>
    ${Object.entries(characters).map(([id, character]) => `<label><input type="radio" name="character" value="${id}"${id === 'tony' ? ' checked' : ''}><span>${esc(character.name)}</span></label>`).join('')}
  </fieldset>
  <header class="conversation-intro">
    <h2 data-scene-room>${esc(characters.tony.room)}</h2>
    <p data-scene-line>${esc(characters.tony.line)}</p>
  </header>
  <section class="conversation-component" id="conversation-preview" tabindex="-1" aria-labelledby="scene-title">
    <div class="conversation-stage-head">
      <h3 id="scene-title" data-scene-title>${esc(characters.tony.scenes[0].heading)}</h3>
      <span class="conversation-signal"><i aria-hidden="true"></i><span data-scene-component>Chart</span></span>
    </div>
    <p data-conversation-status role="status"></p>
    <div class="showcase-card" data-playground-host></div>
    <div class="conversation-outcome" data-scene-outcome hidden>
      <p class="conversation-result" data-scene-result role="status"></p>
      <button type="button" data-scene-reset hidden>Try again</button>
    </div>
  </section>
  <div class="conversation-chat">
    <h3 class="conversation-prompt-heading">Sample prompts</h3>
    <div class="conversation-prompts" aria-label="Sample prompts" data-scene-prompts>
      ${characters.tony.scenes.map(scene => `<button type="button" data-prompt="${esc(scene.cue)}">${esc(scene.cue)}</button>`).join('')}
    </div>
    <form data-conversation-form>
      <label class="conversation-heading" for="prompt">Message your character</label>
      <p id="conversation-mode" data-conversation-mode role="status">Checking for a live provider…</p>
      <input id="prompt" aria-describedby="conversation-mode" maxlength="1000" placeholder="Ask about a component…" required>
      <button type="submit" data-send aria-disabled="true" disabled>Send</button>
    </form>
    <div class="conversation-attachment" data-attachment-tray>
      <input type="file" aria-label="Choose a local draft attachment" hidden>
      <button type="button">Attach file</button>
      <aui-attachment-chip state="ready" removable hidden></aui-attachment-chip>
      <span data-attachment-status role="status"></span>
    </div>
    <div class="conversation-run-controls">
      <button type="button" data-stop disabled>Stop</button>
      <button type="button" data-retry hidden>Retry last reply</button>
      <p class="conversation-live-status" data-live-status role="status"></p>
    </div>
    <section class="conversation-history" aria-labelledby="transcript-title">
      <div class="conversation-history-head">
        <h3 id="transcript-title">Conversation</h3>
        <button type="button" data-follow aria-pressed="true">Follow latest</button>
      </div>
      <div class="conversation-messages" data-conversation-messages role="region" aria-label="Transcript" tabindex="0"></div>
      <div class="conversation-unread">
        <button type="button" data-next-unread hidden>Next unread</button>
        <button type="button" data-jump-latest hidden>Jump to latest</button>
      </div>
    </section>
  </div>
  <footer class="conversation-footer">
    <details class="conversation-catalog">
      <summary>Browse all ${entries.length} components</summary>
      <div class="conversation-picker"><label class="conversation-heading" for="conversation-entry">Component</label>
        <select id="conversation-entry" data-playground-entry>${groups}</select>
        <button type="button" data-surprise>Surprise me</button>
      </div>
    </details>
  </footer>
  <script type="application/json" data-playground-model>${jsonScript(entries)}</script>
</main>
</body>
</html>`;
}
