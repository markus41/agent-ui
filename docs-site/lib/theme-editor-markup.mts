export const themeEditorButton = `
  <button class="theme-editor-trigger" type="button" hidden popovertarget="docs-theme-editor" aria-controls="docs-theme-editor" aria-expanded="false" aria-label="Theme colors" title="Theme colors">
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" aria-hidden="true">
      <path d="M2 4h4m3 0h5M2 8h8m3 0h1M2 12h1m3 0h8"/>
      <circle cx="7.5" cy="4" r="1.5"/><circle cx="11.5" cy="8" r="1.5"/><circle cx="4.5" cy="12" r="1.5"/>
    </svg>
    <span>Colors</span>
  </button>`;

export const themeEditorPanel = `
<section class="theme-editor" id="docs-theme-editor" popover hidden role="dialog" aria-labelledby="theme-editor-title" aria-describedby="theme-editor-description">
  <header class="theme-editor-header">
    <div>
      <h2 id="theme-editor-title">Theme colors</h2>
      <p id="theme-editor-description">Pick a preset or edit individual colors. Changes preview on this page and follow you through the docs.</p>
    </div>
    <button class="theme-editor-close" type="button" popovertarget="docs-theme-editor" popovertargetaction="hide" aria-label="Close theme colors" autofocus>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg>
    </button>
  </header>
  <div class="theme-editor-body">
    <fieldset class="theme-editor-presets">
      <legend>Presets</legend>
      <div class="theme-editor-preset-grid" data-theme-presets></div>
    </fieldset>
    <div class="theme-editor-token-list">
      <h3>Color tokens</h3>
      <p>Tokens apply to the page theme. Explicit themes and named palettes can set their own values.</p>
      <div data-theme-token-groups></div>
    </div>
    <div class="theme-editor-export" data-theme-export hidden>
      <label for="theme-editor-css">Theme CSS</label>
      <textarea id="theme-editor-css" rows="6" readonly spellcheck="false"></textarea>
    </div>
  </div>
  <footer class="theme-editor-footer">
    <p role="status" data-theme-editor-status></p>
    <button type="button" data-theme-restore>Restore colors</button>
    <button type="button" class="theme-editor-copy" data-theme-copy>Copy CSS</button>
  </footer>
</section>`;
