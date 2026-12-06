import { acceptNativeReceipt, observeRunStream, type RunEventFrame } from './run-event-adapters.ts';

export const runSources = [
  { id: 'playback', label: 'Saved playback' },
  { id: 'ag-ui', label: 'AG-UI messages' },
  { id: 'sse', label: 'Server-sent event frames' },
  { id: 'ipc', label: 'IPC receipts · browser simulation' },
] as const;
export type RunSource = (typeof runSources)[number]['id'];

function deliverIpc(frame: RunEventFrame, next: (input: unknown) => void): Promise<void> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (event: MessageEvent) => {
      channel.port1.close();
      channel.port2.close();
      acceptNativeReceipt(event.data, next);
      resolve();
    };
    channel.port2.postMessage({ channel: 'kit.agent-run-event', receipt: frame });
  });
}

export async function deliverRunFrame(source: RunSource, frame: RunEventFrame, next: (input: unknown) => void) {
  if (source === 'ipc') return deliverIpc(frame, next);
  if (source === 'sse') {
    const response = new Response('data: ' + JSON.stringify(frame) + '\n\n', {
      headers: { 'Content-Type': 'text/event-stream' },
    });
    return observeRunStream(response, next);
  }
  next(source === 'ag-ui' ? { ...frame, event: structuredClone(frame.event) } : frame);
}
