export const audioAccept = '.mp3,.wav,audio/mpeg,audio/wav';
export const transcriptAccept = '.txt,.vtt,text/plain,text/vtt';

class InvalidCapture extends Error {}

export function captureError(error: unknown, fallback: string): string {
  return error instanceof InvalidCapture ? error.message : fallback;
}

function checkFile(file: File, extension: RegExp, limit: number, help: string) {
  if (!extension.test(file.name) || !file.size || file.size > limit) throw new InvalidCapture(help);
}

function isWave(bytes: Uint8Array) {
  const ascii = String.fromCharCode(...bytes);
  return ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE';
}

function isMpeg(bytes: Uint8Array) {
  return String.fromCharCode(...bytes.slice(0, 3)) === 'ID3'
    || (bytes[0] === 255 && (bytes[1] & 224) === 224);
}

function checkPlayable(file: File) {
  const media = new Audio();
  const url = URL.createObjectURL(file);
  return new Promise<void>((resolve, reject) => {
    const dispose = () => {
      window.clearTimeout(timer);
      media.removeEventListener('loadedmetadata', ready);
      media.removeEventListener('error', failed);
      media.removeAttribute('src');
      media.load();
      URL.revokeObjectURL(url);
    };
    const ready = () => {
      dispose();
      resolve();
    };
    const failed = () => {
      dispose();
      reject(new InvalidCapture('The browser could not play this audio file. Choose another copy.'));
    };
    const timer = window.setTimeout(failed, 5000);
    media.preload = 'metadata';
    media.addEventListener('loadedmetadata', ready);
    media.addEventListener('error', failed);
    media.src = url;
  });
}

export async function checkAudio(file: File) {
  checkFile(file, /\.(mp3|wav)$/i, 10_000_000, 'Choose a nonempty MP3 or WAV file up to 10 MB.');
  const { readBytes } = await import('./discovery-capture-bytes.ts');
  const buffer = await readBytes(file.slice(0, 12));
  const bytes = new Uint8Array(buffer);
  const valid = /\.wav$/i.test(file.name) ? isWave(bytes) : isMpeg(bytes);
  if (!valid) throw new InvalidCapture('This file does not contain the expected audio format. Choose another copy.');
  await checkPlayable(file);
}

export async function readTranscript(file: File) {
  checkFile(file, /\.(txt|vtt)$/i, 160_000, 'Choose a nonempty TXT or WebVTT file up to 160 KB.');
  const { readBytes } = await import('./discovery-capture-bytes.ts');
  const buffer = await readBytes(file);
  const copy = new TextDecoder('utf-8', { fatal: true }).decode(buffer).trim();
  if (!copy || copy.includes('\0')) throw new InvalidCapture('This transcript has no usable text.');
  if (/\.vtt$/i.test(file.name) && !/^WEBVTT(?:[ \t][^\r\n]*)?\r?\n/.test(copy)) {
    throw new InvalidCapture('A WebVTT transcript must begin with a WEBVTT header.');
  }
  return copy;
}
