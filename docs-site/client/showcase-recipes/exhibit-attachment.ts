import { esc } from '../../lib/html.mts';
import type { exhibitEvidence } from '../../../examples/mcp-workspace/exhibit-evidence.mjs';

export type ExhibitSource = (typeof exhibitEvidence)[number];

export type ExhibitAttachment = Readonly<{
  name: string;
  body: string;
}>;

export function exhibitReference(source: ExhibitSource) {
  return [
    source.still.label, source.record, source.still.description,
    'Source: ' + source.path, 'Revision: ' + source.revision, 'SHA-256: ' + source.sha256,
  ].join('\n');
}

async function loadPinnedImage(source: ExhibitSource, signal: AbortSignal) {
  const response = await fetch(source.still.imageUrl, { signal, mode: 'same-origin', redirect: 'error' });
  if (!response.ok || response.headers.get('content-type') !== 'image/png') throw new Error('Image unavailable');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > 256 * 1024) throw new Error('Unexpected image size');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hash = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  if (hash !== source.sha256) throw new Error('Image revision differs');
  // The bound above keeps this conversion local to a small, known fixture.
  const data = Array.from(new Uint8Array(bytes), byte => String.fromCharCode(byte)).join('');
  return 'data:image/png;base64,' + btoa(data);
}

function reviewHtml(source: ExhibitSource, note: string, image: string) {
  const title = esc(source.still.label);
  const content = esc(note || 'No note was pinned when this attachment was made.');
  const reference = esc(exhibitReference(source));
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title} · Exhibit review</title>
<style>
:root { color-scheme: light dark; font: 1rem/1.55 system-ui, sans-serif; }
* { box-sizing: border-box; }
body { max-inline-size: 60rem; margin: auto; padding: 1rem; }
h1, h2 { line-height: 1.2; }
figure, dd { margin: 0; }
img { display: block; max-inline-size: 100%; block-size: auto; }
figcaption, details { margin-block-start: .75rem; }
summary { min-block-size: 44px; align-content: center; cursor: pointer; }
.note { white-space: pre-wrap; overflow-wrap: anywhere; }
textarea { inline-size: 100%; min-block-size: 11rem; resize: vertical; font: inherit; }
</style></head><body><main>
<h1>${title}</h1>
<p>Exhibit review · ${esc(source.record)}</p>
<figure><img src="${esc(image)}" alt=""><figcaption>${esc(source.still.description)}</figcaption></figure>
<h2>Pinned note</h2><p class="note">${content}</p>
<details><summary>Source revision and image digest</summary>
<p>Select the source record to copy it with your keyboard or device.</p>
<textarea aria-label="Source record" readonly>${reference}</textarea>
</details></main></body></html>`;
}

export async function createExhibitAttachment(source: ExhibitSource, note: string, signal: AbortSignal): Promise<ExhibitAttachment> {
  const image = await loadPinnedImage(source, signal);
  return { name: source.id + '-exhibit-review.html', body: reviewHtml(source, note, image) };
}
