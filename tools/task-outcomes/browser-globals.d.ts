import type axe from 'axe-core';

declare global {
  interface Window {
    compositionReady: Promise<unknown>;
    observedEvents: readonly { name: string; detail: unknown }[];
    axe: typeof axe;
  }
}
