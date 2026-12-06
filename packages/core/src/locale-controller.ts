import type { ReactiveController, ReactiveControllerHost } from 'lit';
import {
  getLocaleContext,
  subscribeLocaleContext,
  type LocaleContext,
} from './localization.js';

type LocaleHost = ReactiveControllerHost & Node;

/** Keeps localized component copy current when the nearest provider changes. */
export class LocaleController implements ReactiveController {
  private stop: (() => void) | undefined;

  constructor(private readonly host: LocaleHost) {
    host.addController(this);
  }

  get context(): LocaleContext {
    return getLocaleContext(this.host);
  }

  hostConnected(): void {
    this.stop = subscribeLocaleContext(this.host, () => this.host.requestUpdate());
  }

  hostDisconnected(): void {
    this.stop?.();
    this.stop = undefined;
  }
}
