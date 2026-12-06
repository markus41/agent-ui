import { Effect } from 'effect';

export function readBytes(file: Blob) {
  return Effect.runPromise(Effect.tryPromise(() => file.arrayBuffer()));
}
